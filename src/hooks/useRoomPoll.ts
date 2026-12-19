'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextPoll,
  PLAYING_POLL_INTERVAL_MS,
  sanitizePlayingIntervalMs,
  type PollPauseReason,
} from '@/hooks/poll-schedule';
import { ApiError, fetchRoom, sendRoomAction } from '@/lib/client/api';
import {
  clearRoomSession,
  loadRoomSession,
  saveRoomSession,
  type StoredSession,
} from '@/lib/client/session';
import type { PublicRoomPreview, RoomAction, SanitizedRoomState } from '@/lib/types';

export type { PollPauseReason } from './poll-schedule';

export type RoomPollStatus = 'loading' | 'joined' | 'join_required' | 'not_found' | 'error';

export interface UseRoomPollResult {
  status: RoomPollStatus;
  state: SanitizedRoomState | null;
  preview: PublicRoomPreview | null;
  session: StoredSession | null;
  notice: string | null;
  errorMessage: string | null;
  sessionExpiredMessage: string | null;
  actionBusy: boolean;
  pollPausedReason: PollPauseReason | null;
  clearNotice: () => void;
  clearError: () => void;
  applyJoinedSession: (session: StoredSession, state: SanitizedRoomState) => void;
  runAction: (action: RoomAction) => Promise<boolean>;
  refreshNow: () => Promise<void>;
}

const POLL_TIMEOUT_MS = 8_000;
const SESSION_EXPIRED_MESSAGE =
  'Your previous session expired, was removed, or host was reclaimed. Join again or reclaim host below.';
const RECONNECTING_MESSAGE = 'Connection interrupted — reconnecting…';

function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'ROOM_NOT_FOUND' || error.status === 404);
}

function isInvalidSessionError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'INVALID_SESSION';
}

function isTransientError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.code === 'NETWORK_ERROR' || error.status >= 500;
  }
  return true;
}

export function useRoomPoll(
  roomCode: string,
  pollIntervalMs = PLAYING_POLL_INTERVAL_MS,
): UseRoomPollResult {
  const normalizedCode = roomCode.trim().toUpperCase();

  const [status, setStatus] = useState<RoomPollStatus>('loading');
  const [state, setState] = useState<SanitizedRoomState | null>(null);
  const [preview, setPreview] = useState<PublicRoomPreview | null>(null);
  const [session, setSession] = useState<StoredSession | null>(() =>
    loadRoomSession(normalizedCode),
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [pollPausedReason, setPollPausedReason] = useState<PollPauseReason | null>(null);

  const mountedRef = useRef(true);
  const codeRef = useRef(normalizedCode);
  const prevCodeRef = useRef(normalizedCode);
  const statusRef = useRef<RoomPollStatus>('loading');
  const stateRef = useRef<SanitizedRoomState | null>(null);
  const previewRef = useRef<PublicRoomPreview | null>(null);
  const sessionRef = useRef<StoredSession | null>(session);
  const versionRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);
  const actionSeqRef = useRef(0);
  const mutationEpochRef = useRef(0);
  const roomEpochRef = useRef(0);
  const inFlightActionsRef = useRef(0);
  const inFlightPollRef = useRef(false);
  const actionBusyRef = useRef(false);
  const errorSourceRef = useRef<'poll' | 'action' | null>(null);

  const timerIdRef = useRef<number | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const pollTimeoutIdRef = useRef<number | null>(null);
  const playingIntervalMsRef = useRef<number>(sanitizePlayingIntervalMs(pollIntervalMs));
  const consecutiveErrorsRef = useRef(0);
  const lastVersionChangeAtRef = useRef<number>(Date.now());
  const finishedEnteredAtRef = useRef<number | null>(null);
  const pollPausedReasonRef = useRef<PollPauseReason | null>(null);

  const setPausedReason = useCallback((reason: PollPauseReason | null) => {
    if (pollPausedReasonRef.current !== reason) {
      pollPausedReasonRef.current = reason;
      setPollPausedReason(reason);
    }
  }, []);

  const clearPollTimer = useCallback(() => {
    if (timerIdRef.current !== null) {
      window.clearTimeout(timerIdRef.current);
      timerIdRef.current = null;
    }
  }, []);

  const clearInFlightPollResources = useCallback(() => {
    if (pollTimeoutIdRef.current !== null) {
      window.clearTimeout(pollTimeoutIdRef.current);
      pollTimeoutIdRef.current = null;
    }
    if (pollAbortRef.current !== null) {
      pollAbortRef.current.abort();
      pollAbortRef.current = null;
    }
  }, []);

  const invalidateInFlightPoll = useCallback(() => {
    requestSeqRef.current += 1;
    inFlightPollRef.current = false;
    clearInFlightPollResources();
  }, [clearInFlightPollResources]);

  const fetchRoomWithTimeout = useCallback(
    async (code: string, opts?: { secret?: string; version?: number }) => {
      clearInFlightPollResources();
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      pollAbortRef.current = controller;

      let timeoutId: number | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          if (pollTimeoutIdRef.current === timeoutId) {
            pollTimeoutIdRef.current = null;
          }
          controller?.abort();
          reject(new ApiError(0, 'NETWORK_ERROR', 'Connection timed out.'));
        }, POLL_TIMEOUT_MS);
        pollTimeoutIdRef.current = timeoutId;
      });

      const fetchPromise = fetchRoom(code, {
        ...opts,
        signal: controller?.signal,
      });
      fetchPromise.catch(() => {});

      try {
        return await Promise.race([fetchPromise, timeoutPromise]);
      } finally {
        if (timeoutId !== null && pollTimeoutIdRef.current === timeoutId) {
          window.clearTimeout(timeoutId);
          pollTimeoutIdRef.current = null;
        }
        if (pollAbortRef.current === controller) {
          pollAbortRef.current = null;
        }
      }
    },
    [clearInFlightPollResources],
  );

  const refreshRef = useRef<(isManual?: boolean) => Promise<void>>(async () => {});

  const scheduleNextPoll = useCallback(() => {
    clearPollTimer();

    if (
      !mountedRef.current ||
      (typeof document !== 'undefined' && document.hidden) ||
      statusRef.current === 'not_found' ||
      statusRef.current === 'loading' ||
      inFlightActionsRef.current > 0 ||
      inFlightPollRef.current
    ) {
      if (statusRef.current === 'not_found') {
        setPausedReason(null);
      }
      return;
    }

    const now = Date.now();
    const phase = statusRef.current === 'joined' ? (stateRef.current?.phase ?? null) : null;
    const idleMs = Math.max(0, now - lastVersionChangeAtRef.current);
    const finishedMs =
      phase === 'finished' && finishedEnteredAtRef.current !== null
        ? Math.max(0, now - finishedEnteredAtRef.current)
        : 0;

    const decision = computeNextPoll({
      status: statusRef.current,
      phase,
      playingIntervalMs: playingIntervalMsRef.current,
      consecutiveErrors: consecutiveErrorsRef.current,
      idleMs,
      finishedMs,
    });

    if (decision.action === 'stop') {
      setPausedReason(null);
      return;
    }

    if (decision.action === 'pause') {
      setPausedReason(decision.reason);
      if (
        decision.reason === 'error' &&
        statusRef.current !== 'error' &&
        errorSourceRef.current === 'poll'
      ) {
        errorSourceRef.current = null;
        setErrorMessage(null);
      }
      return;
    }

    setPausedReason(null);
    timerIdRef.current = window.setTimeout(() => {
      timerIdRef.current = null;
      if (
        !mountedRef.current ||
        (typeof document !== 'undefined' && document.hidden) ||
        statusRef.current === 'not_found' ||
        inFlightActionsRef.current > 0 ||
        inFlightPollRef.current
      ) {
        return;
      }
      void refreshRef.current(false);
    }, decision.delayMs);
  }, [clearPollTimer, setPausedReason]);

  const applyJoinedState = useCallback(
    (nextState: SanitizedRoomState) => {
      const now = Date.now();
      if (versionRef.current === null || versionRef.current !== nextState.version) {
        lastVersionChangeAtRef.current = now;
      }
      if (nextState.phase === 'finished') {
        if (finishedEnteredAtRef.current === null) {
          finishedEnteredAtRef.current = now;
        }
      } else {
        finishedEnteredAtRef.current = null;
      }

      consecutiveErrorsRef.current = 0;
      stateRef.current = nextState;
      previewRef.current = null;
      versionRef.current = nextState.version;
      statusRef.current = 'joined';
      errorSourceRef.current = null;

      setPausedReason(null);
      setState(nextState);
      setPreview(null);
      setStatus('joined');
      setErrorMessage(null);
      setSessionExpiredMessage(null);
    },
    [setPausedReason],
  );

  const applyNotFound = useCallback(
    (activeCode: string) => {
      clearPollTimer();
      if (activeCode.length > 0) {
        clearRoomSession(activeCode);
      }
      consecutiveErrorsRef.current = 0;
      finishedEnteredAtRef.current = null;
      sessionRef.current = null;
      stateRef.current = null;
      previewRef.current = null;
      versionRef.current = null;
      statusRef.current = 'not_found';
      errorSourceRef.current = null;

      setPausedReason(null);
      setSession(null);
      setState(null);
      setPreview(null);
      setNotice(null);
      setErrorMessage(null);
      setSessionExpiredMessage(null);
      setStatus('not_found');
    },
    [clearPollTimer, setPausedReason],
  );

  const handleInvalidSession = useCallback(
    async (activeCode: string, expectedSeq: number) => {
      clearPollTimer();
      clearRoomSession(activeCode);
      finishedEnteredAtRef.current = null;
      sessionRef.current = null;
      stateRef.current = null;
      previewRef.current = null;
      versionRef.current = null;
      statusRef.current = 'loading';
      errorSourceRef.current = null;

      setPausedReason(null);
      setSession(null);
      setState(null);
      setPreview(null);
      setStatus('loading');
      setNotice(null);
      setErrorMessage(null);
      setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);

      try {
        const res = await fetchRoomWithTimeout(activeCode);
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          expectedSeq !== requestSeqRef.current
        ) {
          return;
        }
        if ('joined' in res && !res.joined) {
          consecutiveErrorsRef.current = 0;
          lastVersionChangeAtRef.current = Date.now();
          previewRef.current = res.preview;
          versionRef.current = res.preview.version;
          statusRef.current = 'join_required';
          setPreview(res.preview);
          setStatus('join_required');
          return;
        }
      } catch (previewError) {
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          expectedSeq !== requestSeqRef.current
        ) {
          return;
        }
        if (isNotFoundError(previewError)) {
          applyNotFound(activeCode);
          return;
        }
        consecutiveErrorsRef.current += 1;
        statusRef.current = 'error';
        errorSourceRef.current = 'poll';
        setStatus('error');
        setErrorMessage(
          previewError instanceof Error && previewError.message.length > 0
            ? previewError.message
            : 'Unable to load room details.',
        );
        return;
      }

      consecutiveErrorsRef.current += 1;
      statusRef.current = 'error';
      errorSourceRef.current = 'poll';
      setStatus('error');
      setErrorMessage('Unable to load room details.');
    },
    [applyNotFound, clearPollTimer, fetchRoomWithTimeout, setPausedReason],
  );

  const performRefresh = useCallback(
    async (isManual = false) => {
      const activeCode = codeRef.current;
      clearPollTimer();

      if (activeCode.length === 0) {
        applyNotFound('');
        return;
      }

      if (inFlightActionsRef.current > 0) {
        return;
      }

      if (isManual) {
        const now = Date.now();
        consecutiveErrorsRef.current = 0;
        lastVersionChangeAtRef.current = now;
        if (stateRef.current?.phase === 'finished') {
          finishedEnteredAtRef.current = now;
        }
        setPausedReason(null);
        if (errorSourceRef.current === 'action') {
          errorSourceRef.current = null;
          setErrorMessage(null);
        }
      }

      clearInFlightPollResources();
      const seq = ++requestSeqRef.current;
      const startEpoch = mutationEpochRef.current;
      const startRoomEpoch = roomEpochRef.current;
      const activeSession = sessionRef.current;
      const currentVersion = versionRef.current;

      inFlightPollRef.current = true;

      try {
        const res = await fetchRoomWithTimeout(activeCode, {
          secret: activeSession?.playerSecret,
          version: currentVersion ?? undefined,
        });

        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          seq !== requestSeqRef.current ||
          startEpoch !== mutationEpochRef.current ||
          inFlightActionsRef.current > 0
        ) {
          return;
        }

        if ('unchanged' in res && res.unchanged) {
          consecutiveErrorsRef.current = 0;
          if (isManual || errorSourceRef.current === 'poll') {
            errorSourceRef.current = null;
            setErrorMessage(null);
          }
          return;
        }

        if ('joined' in res && res.joined) {
          applyJoinedState(res.state);
          return;
        }

        if ('joined' in res && !res.joined) {
          consecutiveErrorsRef.current = 0;
          finishedEnteredAtRef.current = null;
          if (versionRef.current === null || versionRef.current !== res.preview.version) {
            lastVersionChangeAtRef.current = Date.now();
          }
          stateRef.current = null;
          previewRef.current = res.preview;
          versionRef.current = res.preview.version;
          statusRef.current = 'join_required';
          errorSourceRef.current = null;

          setPausedReason(null);
          setState(null);
          setPreview(res.preview);
          setStatus('join_required');
          setErrorMessage(null);
        }
      } catch (error) {
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          seq !== requestSeqRef.current ||
          startEpoch !== mutationEpochRef.current ||
          inFlightActionsRef.current > 0
        ) {
          return;
        }

        if (isInvalidSessionError(error) || (error instanceof ApiError && error.status === 403)) {
          await handleInvalidSession(activeCode, seq);
          return;
        }

        if (isNotFoundError(error)) {
          applyNotFound(activeCode);
          return;
        }

        consecutiveErrorsRef.current += 1;

        const hasLoadedView = stateRef.current !== null || previewRef.current !== null;
        if (hasLoadedView) {
          errorSourceRef.current = 'poll';
          setErrorMessage(
            isTransientError(error)
              ? RECONNECTING_MESSAGE
              : error instanceof Error && error.message.length > 0
                ? error.message
                : RECONNECTING_MESSAGE,
          );
          return;
        }

        statusRef.current = 'error';
        errorSourceRef.current = 'poll';
        setStatus('error');
        setErrorMessage(
          error instanceof Error && error.message.length > 0
            ? error.message
            : 'Unable to load room.',
        );
      } finally {
        if (seq === requestSeqRef.current && startRoomEpoch === roomEpochRef.current) {
          inFlightPollRef.current = false;
          if (mountedRef.current) {
            scheduleNextPoll();
          }
        }
      }
    },
    [
      applyJoinedState,
      applyNotFound,
      clearInFlightPollResources,
      clearPollTimer,
      fetchRoomWithTimeout,
      handleInvalidSession,
      scheduleNextPoll,
      setPausedReason,
    ],
  );

  const refreshNow = useCallback(() => performRefresh(true), [performRefresh]);

  useEffect(() => {
    refreshRef.current = performRefresh;
  }, [performRefresh]);

  useEffect(() => {
    mountedRef.current = true;
    codeRef.current = normalizedCode;
    playingIntervalMsRef.current = sanitizePlayingIntervalMs(pollIntervalMs);

    if (prevCodeRef.current !== normalizedCode) {
      prevCodeRef.current = normalizedCode;
      clearPollTimer();
      invalidateInFlightPoll();
      roomEpochRef.current += 1;
      actionSeqRef.current += 1;
      mutationEpochRef.current += 1;
      inFlightActionsRef.current = 0;
      actionBusyRef.current = false;
      errorSourceRef.current = null;
      consecutiveErrorsRef.current = 0;
      lastVersionChangeAtRef.current = Date.now();
      finishedEnteredAtRef.current = null;

      const loaded = loadRoomSession(normalizedCode);
      sessionRef.current = loaded;
      stateRef.current = null;
      previewRef.current = null;
      versionRef.current = null;
      statusRef.current = 'loading';

      setPausedReason(null);
      setSession(loaded);
      setState(null);
      setPreview(null);
      setNotice(null);
      setErrorMessage(null);
      setSessionExpiredMessage(null);
      setActionBusy(false);
      setStatus('loading');
    } else {
      lastVersionChangeAtRef.current = Date.now();
    }

    void refreshRef.current(false);

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') {
        return;
      }
      if (document.hidden) {
        clearPollTimer();
        return;
      }
      if (statusRef.current !== 'not_found' && inFlightActionsRef.current === 0) {
        const now = Date.now();
        consecutiveErrorsRef.current = 0;
        lastVersionChangeAtRef.current = now;
        if (stateRef.current?.phase === 'finished') {
          finishedEnteredAtRef.current = now;
        }
        setPausedReason(null);
        clearPollTimer();
        void refreshRef.current(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      invalidateInFlightPoll();
      clearPollTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearPollTimer, invalidateInFlightPoll, normalizedCode, pollIntervalMs, setPausedReason]);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const clearError = useCallback(() => {
    errorSourceRef.current = null;
    setErrorMessage(null);
  }, []);

  const applyJoinedSession = useCallback(
    (nextSession: StoredSession, nextState: SanitizedRoomState) => {
      const activeCode = codeRef.current;
      if (activeCode.length > 0) {
        saveRoomSession(activeCode, nextSession);
      }

      clearPollTimer();
      invalidateInFlightPoll();
      actionSeqRef.current += 1;
      mutationEpochRef.current += 1;
      sessionRef.current = nextSession;
      setSession(nextSession);
      applyJoinedState(nextState);
      setNotice(null);
      scheduleNextPoll();
    },
    [applyJoinedState, clearPollTimer, invalidateInFlightPoll, scheduleNextPoll],
  );

  const runAction = useCallback(
    async (action: RoomAction): Promise<boolean> => {
      const activeCode = codeRef.current;
      const actionRoomEpoch = roomEpochRef.current;
      const activeSession = sessionRef.current;
      if (activeCode.length === 0 || !activeSession || actionBusyRef.current) {
        return false;
      }

      clearPollTimer();
      invalidateInFlightPoll();
      actionBusyRef.current = true;
      inFlightActionsRef.current += 1;
      mutationEpochRef.current += 1;
      consecutiveErrorsRef.current = 0;
      lastVersionChangeAtRef.current = Date.now();
      errorSourceRef.current = null;
      const myActionSeq = ++actionSeqRef.current;

      setPausedReason(null);
      setActionBusy(true);
      setErrorMessage(null);

      try {
        const res = await sendRoomAction(activeCode, activeSession.playerSecret, action);
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          actionRoomEpoch !== roomEpochRef.current ||
          myActionSeq !== actionSeqRef.current
        ) {
          return false;
        }

        mutationEpochRef.current += 1;
        invalidateInFlightPoll();
        applyJoinedState(res.state);
        setNotice(res.notice ?? null);
        return true;
      } catch (error) {
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          actionRoomEpoch !== roomEpochRef.current ||
          myActionSeq !== actionSeqRef.current
        ) {
          return false;
        }

        if (isInvalidSessionError(error)) {
          invalidateInFlightPoll();
          const seq = requestSeqRef.current;
          mutationEpochRef.current += 1;
          await handleInvalidSession(activeCode, seq);
          return false;
        }

        if (isNotFoundError(error)) {
          applyNotFound(activeCode);
          return false;
        }

        errorSourceRef.current = 'action';
        setErrorMessage(
          error instanceof Error && error.message.length > 0
            ? error.message
            : 'Could not complete action. Please try again.',
        );
        return false;
      } finally {
        if (codeRef.current === activeCode && actionRoomEpoch === roomEpochRef.current) {
          inFlightActionsRef.current = Math.max(0, inFlightActionsRef.current - 1);
          actionBusyRef.current = false;
          if (mountedRef.current) {
            setActionBusy(false);
            if (inFlightActionsRef.current === 0) {
              scheduleNextPoll();
            }
          }
        }
      }
    },
    [
      applyJoinedState,
      applyNotFound,
      clearPollTimer,
      handleInvalidSession,
      invalidateInFlightPoll,
      scheduleNextPoll,
      setPausedReason,
    ],
  );

  return {
    status,
    state,
    preview,
    session,
    notice,
    errorMessage,
    sessionExpiredMessage,
    actionBusy,
    pollPausedReason,
    clearNotice,
    clearError,
    applyJoinedSession,
    runAction,
    refreshNow,
  };
}
