'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, fetchRoom, sendRoomAction } from '@/lib/client/api';
import {
  clearRoomSession,
  loadRoomSession,
  saveRoomSession,
  type StoredSession,
} from '@/lib/client/session';
import type { PublicRoomPreview, RoomAction, SanitizedRoomState } from '@/lib/types';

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
  clearNotice: () => void;
  clearError: () => void;
  applyJoinedSession: (session: StoredSession, state: SanitizedRoomState) => void;
  runAction: (action: RoomAction) => Promise<boolean>;
  refreshNow: () => Promise<void>;
}

const DEFAULT_POLL_INTERVAL_MS = 1750;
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
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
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
  const pollStartedAtRef = useRef(0);
  const actionBusyRef = useRef(false);
  const errorSourceRef = useRef<'poll' | 'action' | null>(null);

  const applyJoinedState = useCallback((nextState: SanitizedRoomState) => {
    stateRef.current = nextState;
    previewRef.current = null;
    versionRef.current = nextState.version;
    statusRef.current = 'joined';
    errorSourceRef.current = null;

    setState(nextState);
    setPreview(null);
    setStatus('joined');
    setErrorMessage(null);
    setSessionExpiredMessage(null);
  }, []);

  const applyNotFound = useCallback((activeCode: string) => {
    if (activeCode.length > 0) {
      clearRoomSession(activeCode);
    }
    sessionRef.current = null;
    stateRef.current = null;
    previewRef.current = null;
    versionRef.current = null;
    statusRef.current = 'not_found';
    errorSourceRef.current = null;

    setSession(null);
    setState(null);
    setPreview(null);
    setNotice(null);
    setErrorMessage(null);
    setSessionExpiredMessage(null);
    setStatus('not_found');
  }, []);

  const handleInvalidSession = useCallback(
    async (activeCode: string, expectedSeq: number) => {
      clearRoomSession(activeCode);
      sessionRef.current = null;
      stateRef.current = null;
      previewRef.current = null;
      versionRef.current = null;
      statusRef.current = 'loading';
      errorSourceRef.current = null;

      setSession(null);
      setState(null);
      setPreview(null);
      setStatus('loading');
      setNotice(null);
      setErrorMessage(null);
      setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);

      try {
        const res = await fetchRoom(activeCode);
        if (
          !mountedRef.current ||
          codeRef.current !== activeCode ||
          expectedSeq !== requestSeqRef.current
        ) {
          return;
        }
        if ('joined' in res && !res.joined) {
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

      statusRef.current = 'error';
      errorSourceRef.current = 'poll';
      setStatus('error');
      setErrorMessage('Unable to load room details.');
    },
    [applyNotFound],
  );

  const performRefresh = useCallback(
    async (isManual = false) => {
      const activeCode = codeRef.current;
      if (activeCode.length === 0) {
        applyNotFound('');
        return;
      }

      if (isManual && errorSourceRef.current === 'action') {
        errorSourceRef.current = null;
        setErrorMessage(null);
      }

      const seq = ++requestSeqRef.current;
      const startEpoch = mutationEpochRef.current;
      const startRoomEpoch = roomEpochRef.current;
      const activeSession = sessionRef.current;
      const currentVersion = versionRef.current;

      inFlightPollRef.current = true;
      pollStartedAtRef.current = Date.now();

      try {
        const res = await fetchRoom(activeCode, {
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
          stateRef.current = null;
          previewRef.current = res.preview;
          versionRef.current = res.preview.version;
          statusRef.current = 'join_required';
          errorSourceRef.current = null;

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
        }
      }
    },
    [applyJoinedState, applyNotFound, handleInvalidSession],
  );

  const refreshNow = useCallback(() => performRefresh(true), [performRefresh]);

  const refreshRef = useRef(performRefresh);
  useEffect(() => {
    refreshRef.current = performRefresh;
  }, [performRefresh]);

  useEffect(() => {
    mountedRef.current = true;
    codeRef.current = normalizedCode;

    if (prevCodeRef.current !== normalizedCode) {
      prevCodeRef.current = normalizedCode;
      roomEpochRef.current += 1;
      requestSeqRef.current += 1;
      actionSeqRef.current += 1;
      mutationEpochRef.current += 1;
      inFlightActionsRef.current = 0;
      inFlightPollRef.current = false;
      pollStartedAtRef.current = 0;
      actionBusyRef.current = false;
      errorSourceRef.current = null;

      const loaded = loadRoomSession(normalizedCode);
      sessionRef.current = loaded;
      stateRef.current = null;
      previewRef.current = null;
      versionRef.current = null;
      statusRef.current = 'loading';

      setSession(loaded);
      setState(null);
      setPreview(null);
      setNotice(null);
      setErrorMessage(null);
      setSessionExpiredMessage(null);
      setActionBusy(false);
      setStatus('loading');
    }

    void refreshRef.current(false);

    const intervalMs =
      Number.isFinite(pollIntervalMs) && pollIntervalMs > 0
        ? pollIntervalMs
        : DEFAULT_POLL_INTERVAL_MS;

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (statusRef.current === 'not_found' || inFlightActionsRef.current > 0) {
        return;
      }
      if (inFlightPollRef.current && Date.now() - pollStartedAtRef.current < 8000) {
        return;
      }
      void refreshRef.current(false);
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        !document.hidden &&
        statusRef.current !== 'not_found' &&
        inFlightActionsRef.current === 0
      ) {
        void refreshRef.current(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      inFlightPollRef.current = false;
      pollStartedAtRef.current = 0;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [normalizedCode, pollIntervalMs]);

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

      requestSeqRef.current += 1;
      inFlightPollRef.current = false;
      pollStartedAtRef.current = 0;
      actionSeqRef.current += 1;
      mutationEpochRef.current += 1;
      sessionRef.current = nextSession;
      setSession(nextSession);
      applyJoinedState(nextState);
      setNotice(null);
    },
    [applyJoinedState],
  );

  const runAction = useCallback(
    async (action: RoomAction): Promise<boolean> => {
      const activeCode = codeRef.current;
      const actionRoomEpoch = roomEpochRef.current;
      const activeSession = sessionRef.current;
      if (activeCode.length === 0 || !activeSession || actionBusyRef.current) {
        return false;
      }

      actionBusyRef.current = true;
      inFlightActionsRef.current += 1;
      mutationEpochRef.current += 1;
      requestSeqRef.current += 1;
      inFlightPollRef.current = false;
      pollStartedAtRef.current = 0;
      errorSourceRef.current = null;
      const myActionSeq = ++actionSeqRef.current;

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
        requestSeqRef.current += 1;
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
          const seq = ++requestSeqRef.current;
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
          }
        }
      }
    },
    [applyJoinedState, applyNotFound, handleInvalidSession],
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
    clearNotice,
    clearError,
    applyJoinedSession,
    runAction,
    refreshNow,
  };
}
