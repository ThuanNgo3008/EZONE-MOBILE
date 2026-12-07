import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { AppButton, AppText, ScreenContainer } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import ChatToolButton from '../components/ChatToolButton';
import ChatFeedback from '../components/ChatFeedback';
import LocationMapPreview from '../components/LocationMapPreview';
import useLocationCountdown from '../components/useLocationCountdown';
import MediaSheet, { MediaAction } from '../../../shared/ui/MediaSheet';
import PhotoReview from '../../../shared/ui/PhotoReview';
import { freshLocation, locationCoordinates, locationMapUrl } from '../data/locationFix';
import { formatLocationCountdown } from '../data/locationCountdown';
let operations = 0;
export function useSecureSharing(state, roomId, isFocused = () => true) {
  const { t, language } = useTranslation();
  const { store, session, sharingIO: io } = state.integration;
  const [panel, setPanel] = useState(null),
    [asset, setAsset] = useState(null),
    [fix, setFix] = useState(null),
    [minutes, setMinutes] = useState(0),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [locationGate, setLocationGate] = useState(null),
    [error, setError] = useState(false),
    [detail, setDetail] = useState(null),
    [previews, setPreviews] = useState({}),
    [locationCards, setLocationCards] = useState({}),
    [live, setLive] = useState(null);
  const life = useRef({
    alive: false,
    scope: state.scope,
    roomId,
    epoch: 0,
    live: null,
    busy: false,
    upload: null,
    files: new Set(),
    video: null,
    mediaIntent: null,
    locationIntent: null,
    images: new Map(),
    imageLoads: new Map(),
    automaticImageAttempts: new Set(),
    locationCards: new Map(),
  });
  const latest = useRef(null);
  const authorized =
    !!io &&
    !!store.sharingRequest &&
    state.room?.status === 'Active' &&
    state.room.sharingEnabled !== false &&
    state.reveal?.value?.status === 'Revealed' &&
    !state.reveal?.error &&
    !state.moderation?.chatRestricted;
  const realtimeAvailable = state.connectionStatus === 'connected' &&
    state.realtimeInterrupted !== true;
  latest.current = { authorized, isFocused, messages: state.messages, detail };
  const ownsRoom = useCallback(
    () =>
      life.current.alive &&
      life.current.scope === state.scope &&
      life.current.roomId === roomId &&
      session.getSnapshot().accountKey === state.scope &&
      latest.current.authorized &&
      latest.current.isFocused(),
    [session, state.scope, roomId],
  );
  const current = useCallback(() => ownsRoom() && (!AppState?.currentState || AppState.currentState === 'active'), [ownsRoom]);
  const stop = useCallback(async () => {
    const value = life.current.live;
    life.current.live = null;
    io?.stopLocation?.();
    setLive(null);
    if (value && session.getSnapshot().accountKey === state.scope) {
      const result = await store.sharingRequest(roomId, value.id + '/stop', {}).catch(() => null);
      if (result?.accepted && ownsRoom()) {
        const card = { kind: 'LiveLocation', active: false, version: result.value.version };
        life.current.locationCards.set(value.id, card);
        setLocationCards(Object.fromEntries(life.current.locationCards));
      }
    }
  }, [store, roomId, session, state.scope, io, ownsRoom]);
  const loadImage = useCallback((messageId) => {
    const owner = life.current;
    if (!current()) return Promise.resolve(null);
    if (owner.images.has(messageId)) return Promise.resolve(owner.images.get(messageId));
    if (owner.imageLoads.has(messageId)) return owner.imageLoads.get(messageId);
    const epoch = owner.epoch;
    const work = (async () => {
      const file = await store.sharingTransfer(roomId, messageId, { upload: false });
      const uri = file.value?.uri;
      if (!file.accepted || !uri) return null;
      if (!current() || owner.epoch !== epoch ||
          !latest.current.messages.some(item => item.messageId === messageId && item.kind === 'Image' && !item.recalled)) {
        io.release(uri);
        return null;
      }
      owner.images.set(messageId, uri);
      owner.files.add(uri);
      if (owner.images.size > 6) {
        for (const [id, previous] of owner.images) {
          if (id === messageId || previous === latest.current.detail?.uri) continue;
          owner.images.delete(id);
          owner.files.delete(previous);
          io.release(previous);
          break;
        }
      }
      setPreviews(Object.fromEntries(owner.images));
      return uri;
    })().finally(() => {
      if (owner.imageLoads.get(messageId) === work) owner.imageLoads.delete(messageId);
    });
    owner.imageLoads.set(messageId, work);
    return work;
  }, [current, io, roomId, store]);
  useEffect(() => {
    const owner = life.current;
    owner.alive = true;
    owner.scope = state.scope;
    owner.roomId = roomId;
    setPanel(null);
    setDetail(null);
    setAsset(null);
    setFix(null);
    setPreviews({});
    setLocationCards({});
    setLocationGate(null);
    setLive(null);
    setConsent(false);
    setBusy(false);
    owner.busy = false;
    owner.epoch += 1;
    return () => {
      owner.alive = false;
      owner.epoch += 1;
      store.cancelSharingTransfers?.(roomId);
      owner.mediaIntent = null;
      owner.locationIntent = null;
      owner.upload = null;
      const value = owner.live;
      owner.live = null;
      if (value) {
        io?.stopLocation?.();
        if (session.getSnapshot().accountKey === state.scope)
          store.sharingRequest(roomId, value.id + '/stop', {}).catch(() => {});
      }
      owner.files?.forEach(uri => io?.release(uri));
      owner.files?.clear();
      owner.images.clear();
      owner.imageLoads.clear();
      owner.automaticImageAttempts.clear();
      owner.locationCards.clear();
      io?.closeViewer?.();
    };
  }, [store, session, io, roomId, state.scope]);
  useEffect(() => {
    if (authorized) return;
    life.current.epoch += 1;
    life.current.busy = false;
    life.current.upload = null;
    life.current.mediaIntent = null;
    life.current.locationIntent = null;
    store.cancelSharingTransfers?.(roomId);
    io?.closeViewer?.();
    life.current.video = null;
    stop();
    setDetail(null);
    setPanel(null);
    setBusy(false);
    setAsset(null);
    setFix(null);
    setConsent(false);
    life.current.files.forEach(uri => io?.release(uri));
    life.current.files.clear();
    life.current.images.clear();
    life.current.imageLoads.clear();
    life.current.automaticImageAttempts.clear();
    life.current.locationCards.clear();
    setPreviews({});
    setLocationCards({});
    setLocationGate(null);
  }, [authorized, io, roomId, stop, store]);
  useEffect(() => {
    if (!io) return;
    let updating = false;
    const timer = setInterval(async () => {
      const item = life.current.live;
      if (!item || updating) return;
      if (
        !current() ||
        !authorized ||
        Date.now() >= Date.parse(item.expiresAt)
      ) {
        await stop();
        return;
      }
      updating = true;
      try {
        const coordinate = await io.locate(false);
        if (!current() || life.current.live !== item) return;
        const point = freshLocation(coordinate);
        if (!point) throw new Error('location_unavailable');
        const receipt = await store.sharingRequest(
          roomId,
          item.id + '/update',
          { ...point, expectedVersion: item.version },
        );
        if (!receipt.accepted) throw new Error();
        item.version = receipt.value.version;
      } catch {
        if (life.current.live === item) {
          await stop();
          if (current()) setError(true);
        }
      } finally {
        updating = false;
      }
    }, 10000);
    const listener = AppState?.addEventListener?.('change', value => {
      if (value !== 'active') stop();
    });
    return () => {
      clearInterval(timer);
      listener?.remove();
    };
  }, [io, store, session, roomId, state.scope, authorized, current, stop]);
  const previewId = detail?.messageId;
  const previewKind = detail?.kind;
  const previewExpiry = detail?.expiresAt;
  const previewMessageVersion = state.messages.find(message =>
    message.messageId === previewId)?.version;
  useEffect(() => {
    if (!previewId || !['Location', 'LiveLocation'].includes(previewKind)) return;
    const expiresAt = Date.parse(previewExpiry) || Date.now();
    const epoch = life.current.epoch;
    let viewing = true;
    let updating = false;
    const samePreview = () => viewing && life.current.epoch === epoch;
    const valid = () =>
      samePreview() &&
      current() &&
      !latest.current.messages.some(
        m => m.messageId === previewId && m.recalled,
      );
    const expire = () => {
      if (samePreview())
        setDetail(old =>
          old?.messageId === previewId && old.active
            ? {
                ...old,
                active: false,
                latitude: null,
                longitude: null,
                accuracy: null,
              }
            : old,
        );
    };
    const expiry = setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    const refresh = async () => {
      if (!valid() || updating || Date.now() >= expiresAt) return;
      updating = true;
      try {
        const result = await store.sharingRequest(roomId, previewId, undefined);
        if (!valid()) return;
        if (Date.now() >= expiresAt) expire();
        else if (result.accepted) setDetail(result.value);
        else setDetail(null);
      } catch {
        if (valid()) {
          setDetail(null);
          setError(true);
        }
      } finally {
        updating = false;
      }
    };
    // SignalR message-version events are the primary refresh signal. A bounded
    // REST poll remains active only while the room's realtime transport is down.
    if (Number.isSafeInteger(previewMessageVersion) &&
        previewMessageVersion > (detail?.version ?? -1) && realtimeAvailable)
      refresh();
    const timer = realtimeAvailable ? null : setInterval(refresh, 5000);
    return () => {
      viewing = false;
      if (timer) clearInterval(timer);
      clearTimeout(expiry);
    };
  }, [previewId, previewKind, previewExpiry, previewMessageVersion, detail?.version,
    realtimeAvailable, store, roomId, current]);
  const perform = async (task, allowActivityResult = false) => {
    if (!current() || !authorized || life.current.busy) return;
    const epoch = life.current.epoch;
    life.current.busy = true;
    setBusy(true);
    setProgress(0);
    setError(false);
    const valid = () => (allowActivityResult ? ownsRoom() : current()) && life.current.epoch === epoch;
    try {
      await task(valid);
    } catch (e) {
      if (valid()) {
        if (e?.code === 'sharing_location_disabled') setLocationGate('disabled');
        else if (e?.code === 'sharing_camera') setError('cameraUnavailable');
        else if (e?.code === 'sharing_permission') setError(allowActivityResult ? 'cameraPermission' : 'permission');
        else if (['location_permission', 'location_unavailable'].includes(e?.code)) setError('locationUnavailable');
        else if (e?.code === 'invalid_sharing_request') setError('invalidMedia');
        else if (e?.code === 'firestore_quota') setError('firestoreQuota');
        else if (e?.code === 'sharing_disabled') setError('disabled');
        else if (e?.code === 'sharing_service_unavailable') setError('serviceUnavailable');
        else if (e?.code === 'sharing_quota') setError('uploadLimit');
        else if (e?.code === 'sharing_item_unavailable') setError('itemUnavailable');
        else if (e?.code === 'unauthorized') setError('sessionUnavailable');
        else if (e?.code === 'chat_restricted') setError('restricted');
        else if (['forbidden', 'sharing_not_active', 'sharing_unavailable', 'sharing_expired'].includes(e?.code)) setError('unavailable');
        else if (e?.code === 'sharing_uncertain') setError('awaitingConfirmation');
        else if (e?.code === 'sharing_ready_to_retry') setError('readyToRetry');
        else if (e?.code === 'sharing_location_stale') setError('locationStale');
        else setError(allowActivityResult ? 'photoUnavailable' : true);
      }
    } finally {
      if (life.current.epoch === epoch) {
        life.current.busy = false;
        if (
          life.current.alive &&
          session.getSnapshot().accountKey === state.scope &&
          life.current.roomId === roomId
        )
          setBusy(false);
      }
    }
  };
  const open = () => {
    if (!authorized || !current()) return;
    Keyboard?.dismiss?.();
    setPanel('Tray');
    setFix(null);
    setDetail(null);
    setConsent(false);
    setMinutes(0);
    setError(false);
    setLocationGate(null);
  };
  const close = () => {
    life.current.epoch += 1;
    store.cancelSharingTransfers?.(roomId);
    if ((panel === 'Location' || panel === 'Tray') && !life.current.live) io?.stopLocation?.();
    const upload = life.current.upload;
    life.current.upload = null;
    life.current.mediaIntent = null;
    life.current.locationIntent = null;
    if (upload && session.getSnapshot().accountKey === state.scope)
      store
        .sharingRequest(roomId, 'uploads/' + upload + '/cancel', {})
        .catch(() => {});
    if (asset?.uri) {
      io?.release(asset.uri);
      life.current.files.delete(asset.uri);
    }
    setAsset(null);
    setFix(null);
    setDetail(null);
    setPanel(null);
    setLocationGate(null);
    setBusy(false);
    life.current.busy = false;
  };
  const pick = kind =>
    perform(async valid => {
      const selected = await io.pick(kind, { facing: asset?.facing || 'back', language });
      if (!valid()) {
        if (selected?.uri) io.release(selected.uri);
        return;
      }
      if (!selected) return;
      if (asset?.uri) {
        io.release(asset.uri);
        life.current.files.delete(asset.uri);
      }
      if (selected?.uri) life.current.files?.add(selected.uri);
      setAsset({ ...selected, source: kind });
      setDetail(null);
      setFix(null);
    }, true);
  const chooseLocation = (requestPermission = false) => perform(async valid => {
    const access = await io.locationAccess?.();
    if (!valid()) return;
    if (access === 'disabled' || (access === 'permission' && !requestPermission)) {
      setLocationGate(access);
      setPanel('Tray');
      return;
    }
    setLocationGate(null);
    setConsent(false);
    setFix(null);
    const value = await io.locate(requestPermission || !io.locationAccess);
    if (!valid()) return;
    if (!freshLocation(value))
      throw Object.assign(new Error(), { code: 'location_unavailable' });
    setFix(value);
    setPanel('Location');
  });
  const readOperation = async intent => {
    const receipt = await store.sharingRequest(roomId, `operations/${intent.operationId}`, undefined);
    if (!receipt.accepted) throw Object.assign(new Error(), { code: 'sharing_uncertain' });
    return receipt.value;
  };
  const confirmWrite = async (intent, write, valid) => {
    if (intent.attempted) {
      const existing = await readOperation(intent);
      if (existing.status === 'Committed') return existing;
      if (['Cancelled', 'Expired'].includes(existing.status))
        throw Object.assign(new Error(), { code: 'sharing_unavailable' });
      if (!['Missing', 'Failed', 'Pending'].includes(existing.status))
        throw Object.assign(new Error(), { code: 'sharing_uncertain' });
      if (error === 'awaitingConfirmation')
        throw Object.assign(new Error(), { code: 'sharing_ready_to_retry' });
    }
    if (!valid()) return null;
    intent.attempted = true;
    try {
      const value = await write();
      if (value?.accepted) return value.value;
    } catch (failure) {
      if (['invalid_sharing_request', 'forbidden', 'chat_restricted', 'unauthorized',
        'sharing_unavailable', 'sharing_disabled', 'sharing_service_unavailable', 'sharing_quota',
        'sharing_expired', 'sharing_not_active', 'firestore_quota', 'sharing_location_stale',
      ].includes(failure?.code))
        throw failure;
    }
    if (!valid()) return null;
    const existing = await readOperation(intent);
    if (existing.status === 'Committed') return existing;
    throw Object.assign(new Error(), { code: 'sharing_uncertain' });
  };
  const send = () =>
    perform(async valid => {
      if (asset) {
        if (life.current.mediaIntent?.uri !== asset.uri)
          life.current.mediaIntent = {
            uri: asset.uri,
            operationId: 'media-' + Date.now() + '-' + ++operations,
          };
        const intent = life.current.mediaIntent;
        await confirmWrite(intent, async () => {
          if (!valid()) return null;
          const init = await store.sharingRequest(roomId, 'uploads', {
            kind: asset.kind, mime: asset.mime, bytes: asset.bytes, operationId: intent.operationId,
          });
          if (!init.accepted) return null;
          if (!valid()) {
            if (session.getSnapshot().accountKey === state.scope)
              await store.sharingRequest(roomId, `uploads/${init.value.uploadId}/cancel`, {}).catch(() => {});
            return null;
          }
          life.current.upload = init.value.uploadId;
          setProgress(0);
          return store.sharingTransfer(roomId, init.value.uploadId, {
            upload: true,
            uri: asset.uri,
            onProgress: v => {
              if (valid()) setProgress(v);
            },
          });
        }, valid);
        if (!valid()) return;
        life.current.upload = null;
        io.release(asset.uri);
        life.current.files.delete(asset.uri);
        setAsset(null);
        setPanel(null);
        await store.reconcileMessages(roomId).catch(() => {});
      } else if (fix && consent) {
        const point = freshLocation(fix);
        if (!point && !life.current.locationIntent?.attempted) {
          setConsent(false);
          setError('locationStale');
          return;
        }
        if (life.current.locationIntent?.fix !== fix || life.current.locationIntent?.minutes !== minutes)
          life.current.locationIntent = { fix, minutes, operationId: 'location-' + Date.now() + '-' + ++operations };
        const intent = life.current.locationIntent;
        const result = await confirmWrite(intent, () => point
          ? store.sharingRequest(roomId, 'location', { ...point, minutes, operationId: intent.operationId })
          : Promise.reject(Object.assign(new Error(), { code: 'sharing_location_stale' })), valid);
        if (!result || !valid()) return;
        if (minutes > 0) {
          const id = result.messageId;
          try {
            if (!valid()) return;
            const response = await store.sharingRequest(roomId, id, undefined);
            if (!valid()) return;
            if (!response.accepted || !response.value.active)
              throw new Error('sharing_expired');
            const item = {
              id,
              version: response.value.version,
              expiresAt: response.value.expiresAt,
            };
            life.current.live = item;
            setLive(item);
            life.current.locationCards.set(id, {
              kind: 'LiveLocation', active: true, version: item.version, expiresAt: item.expiresAt,
              point: locationCoordinates(response.value) ? response.value : null,
            });
            setLocationCards(Object.fromEntries(life.current.locationCards));
          } finally {
            if (
              life.current.live?.id !== id &&
              session.getSnapshot().accountKey === state.scope
            )
              await store
                .sharingRequest(roomId, id + '/stop', {})
                .catch(() => {});
          }
        }
        if (!valid()) return;
        setPanel(null);
        setFix(null);
        setConsent(false);
        await store.reconcileMessages(roomId).catch(() => {});
      }
    });
  const openMessage = message =>
    perform(async valid => {
      const canView = () =>
        valid() &&
        !latest.current.messages.some(
          entry => entry.messageId === message.messageId && entry.recalled,
        );
      const result = await store.sharingRequest(
        roomId,
        message.messageId,
        undefined,
      );
      if (!canView() || !result.accepted) return;
      let value = result.value;
      if (value.kind === 'Image') {
        const uri = await loadImage(message.messageId);
        if (!canView()) return;
        if (!uri) throw new Error('image_unavailable');
        value = { ...value, uri };
      } else if (value.kind === 'Video') {
        const file = await store.sharingTransfer(roomId, message.messageId, {
          upload: false,
        });
        if (!canView() || !file.accepted) {
          if (file.value?.uri) io.release(file.value.uri);
          return;
        }
        life.current.files?.add(file.value.uri);
        value = { ...value, uri: file.value.uri };
        life.current.video = message.messageId;
        try {
          await io.play(value.uri);
        } finally {
          if (life.current.video === message.messageId)
            life.current.video = null;
          io.release(value.uri);
          life.current.files.delete(value.uri);
        }
        return;
      }
      setDetail(value);
      setPanel('Preview');
    });
  useEffect(() => {
    for (const message of state.messages) {
      if (!message.recalled) continue;
      if (previews[message.messageId]) {
        io?.release(previews[message.messageId]);
        life.current.files.delete(previews[message.messageId]);
        life.current.images.delete(message.messageId);
        setPreviews(old => {
          const next = { ...old };
          delete next[message.messageId];
          return next;
        });
      }
      if (detail?.messageId === message.messageId) {
        setDetail(null);
        setPanel(null);
      }
      if (life.current.video === message.messageId) {
        io?.closeViewer?.();
        life.current.video = null;
      }
      if (life.current.live?.id === message.messageId) stop();
    }
  }, [state.messages, previews, detail, io, stop]);
  const recentImages = JSON.stringify(state.messages
    .filter(message => message.kind === 'Image' && !message.recalled)
    .slice(-4).map(message => [message.messageId, message.version ?? 0]));
  useEffect(() => {
    if (!authorized || panel) return;
    let active = true;
    const recent = JSON.parse(recentImages);
    const attempts = life.current.automaticImageAttempts;
    const keys = new Set(recent.map(item => JSON.stringify(item)));
    for (const key of attempts) if (!keys.has(key)) attempts.delete(key);
    const download = async () => {
      for (const item of recent) {
        if (!active || !current()) return;
        const key = JSON.stringify(item);
        if (attempts.has(key)) continue;
        attempts.add(key);
        try { await loadImage(item[0]); }
        catch (problem) {
          if (['firestore_quota', 'sharing_disabled', 'unauthorized'].includes(problem?.code)) return;
          // A failed thumbnail remains a placeholder. A user tap can retry it.
        }
      }
    };
    download();
    return () => { active = false; };
  }, [authorized, current, loadImage, panel, recentImages]);
  const watchedLocations = JSON.stringify(state.messages.filter(message => !message.recalled &&
    ['Location', 'LiveLocation'].includes(message.kind)).slice(-8).map(({ messageId, version, kind }) => [messageId, version || 0, kind]));
  useEffect(() => {
    if (!authorized) return;
    const watched = JSON.parse(watchedLocations);
    const cards = life.current.locationCards;
    let active = true, reading = false;
    const read = async () => {
      if (!active || !current() || reading) return;
      reading = true;
      let changed = false;
      try {
        const tracked = new Set(watched.map(([id]) => id));
        for (const id of cards.keys()) {
          if (!tracked.has(id) && id !== life.current.live?.id) {
            cards.delete(id);
            changed = true;
          }
        }
        for (const [id, version, kind] of watched) {
          if (!active || !current()) break;
          if (kind === 'LiveLocation' && id === previewId) continue;
          const old = cards.get(id);
          const expired = old?.active && Date.parse(old.expiresAt) <= Date.now();
          if (expired) {
            cards.set(id, { ...old, active: false, point: null });
            changed = true;
            continue;
          }
          if (old && old.version >= version && (kind === 'Location' || !old.active)) continue;
          try {
            const result = await store.sharingRequest(roomId, id, undefined);
            if (!active || !current()) break;
            const value = result.value;
            if (!result.accepted || value?.messageId !== id || value.kind !== kind ||
                value.version < (cards.get(id)?.version ?? 0)) continue;
            const point = value.active && locationCoordinates(value) ? value : null;
            cards.set(id, { kind, active: value.active, version: value.version, expiresAt: value.expiresAt, point });
            changed = true;
          } catch (problem) {
            if (problem.code === 'firestore_quota') {
              // Cached text can stay visible. Private coordinates cannot
              // outlive the server check for an active sharing lease.
              for (const [cardId, card] of cards) {
                if (card.active) {
                  cards.delete(cardId);
                  changed = true;
                }
              }
              break;
            }
            if (active && current() && cards.get(id)?.active) {
              cards.delete(id);
              changed = true;
            }
          }
        }
      } finally {
        reading = false;
        if (changed && active && current()) setLocationCards(Object.fromEntries(cards));
      }
    };
    read();
    const timer = realtimeAvailable ? null : setInterval(read, 10000);
    return () => { active = false; if (timer) clearInterval(timer); };
  }, [authorized, current, previewId, realtimeAvailable, roomId, watchedLocations, store]);
  const visible =
    authorized &&
    life.current.scope === state.scope &&
    life.current.roomId === roomId;
  const imageViewer = panel === 'Preview' && detail?.kind === 'Image' && !!detail.uri;
  const location = panel === 'Preview' && ['Location', 'LiveLocation'].includes(detail?.kind) ? detail : fix;
  const coordinates = locationCoordinates(location);
  const remaining = useLocationCountdown(detail?.expiresAt, panel === 'Preview' && detail?.active);
  const locationVisible = !!coordinates && (panel !== 'Preview' || detail?.active && remaining > 0);
  const openMap = async () => {
    if (!current() || !detail?.active ||
        (detail.expiresAt && Date.now() >= Date.parse(detail.expiresAt))) return;
    const url = locationMapUrl(detail);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      if (current()) setError('map');
    }
  };
  const sharingFeedback = error
    ? t(error === 'firestoreQuota' ? 'chat.firestoreQuota'
      : error === 'sessionUnavailable' ? 'chat.sessionUnavailable'
      : error === 'restricted' ? 'moderation.chat_restricted'
      : typeof error === 'string' ? 'sharingV2.' + (error === 'map' ? 'mapUnavailable' : error) : 'sharingV2.error')
    : progress > 0 ? `${t('sharingV2.progress')} ${Math.floor(progress * 100)}%` : t('sharingV2.busy');
  const feedback = busy || error ? (
    <ChatFeedback pending={busy && !error}>{sharingFeedback}</ChatFeedback>
  ) : null;
  const locationCard = location ? (
    <View style={styles.locationCard}>
      {locationVisible ? <LocationMapPreview point={location} live={detail?.kind === 'LiveLocation' || minutes > 0} /> : null}
      <AppText variant="titleSmall">{t(locationVisible ? 'sharingV2.locationOverview' : 'sharingV2.expired')}</AppText>
      {locationVisible ? <>
        <AppText variant="bodyMedium">{coordinates.replace(',', ', ')}</AppText>
        <AppText variant="labelSmall" color={colors.textSecondary}>
          {t('sharingV2.accuracy')} {Math.ceil(location.accuracy)} m
        </AppText>
        {fix?.simulated ? <AppText variant="labelSmall" color={colors.textSecondary}>{t('sharingV2.emulatedLocation')}</AppText> : null}
        {detail?.kind === 'LiveLocation' && remaining > 0 ? (
          <AppText variant="labelSmall">{t('sharingV2.remaining', { time: formatLocationCountdown(remaining) })}</AppText>
        ) : null}
        {detail ? <AppButton title={t('sharingV2.openMap')} variant="secondary" onPress={openMap} /> : null}
      </> : null}
    </View>
  ) : null;
  const locationSettings = async () => {
    try { await io.openLocationSettings?.(); }
    catch { if (ownsRoom()) setError('locationUnavailable'); }
  };
  const controls = visible ? (
    <>
      {error && !panel ? feedback : null}
      {imageViewer ? (
        <PhotoReview key={detail.uri} uri={detail.uri} onClose={close} />
      ) : panel === 'Preview' ? (
        <MediaSheet title={t('sharingV2.viewLocation')} onClose={close}>
          {locationCard}
          {feedback}
        </MediaSheet>
      ) : panel === 'Tray' ? (
        <MediaSheet title={t('sharingV2.title')} onClose={close}>
          <MediaAction kind="camera" label={t('sharingV2.cameraPhotos')} disabled={busy}
            onPress={() => { setError(false); setLocationGate(null); setPanel('Camera'); }} />
          <MediaAction kind="location" label={t('sharingV2.shareLocation')} disabled={busy}
            onPress={() => chooseLocation()} />
          {locationGate === 'permission' ? <>
            <AppText style={styles.feedback} variant="bodyMedium">{t('sharingV2.locationRationale')}</AppText>
            <AppButton title={t('sharingV2.checkPermission')} variant="secondary" loading={busy} onPress={() => chooseLocation(true)} />
          </> : null}
          {!locationGate && error === 'locationUnavailable' ? (
            <AppButton title={t('sharingV2.refreshLocation')} variant="secondary" loading={busy} onPress={() => chooseLocation()} />
          ) : null}
          {locationGate === 'disabled' ? <>
            <AppText style={styles.feedback} variant="bodyMedium">{t('sharingV2.locationDisabled')}</AppText>
            <AppButton title={t('sharingV2.locationSettings')} variant="secondary" disabled={busy} onPress={locationSettings} />
          </> : null}
          {feedback}
        </MediaSheet>
      ) : panel === 'Camera' && asset?.kind === 'Image' ? (
        <PhotoReview key={asset.uri} uri={asset.uri} onClose={close} busy={busy} feedback={feedback}
          onConfirm={send} confirmLabel={t(error === 'awaitingConfirmation' ? 'sharingV2.checkStatus' : 'sharingV2.sendPhoto')}
          replaceLabel={t(asset.source === 'Camera' ? 'sharingV2.retake' : 'sharingV2.chooseAnother')}
          onReplace={() => pick(asset.source)} />
      ) : panel === 'Camera' ? (
        <MediaSheet title={t('sharingV2.cameraPhotos')} onClose={close}>
          {asset ? <AppText style={styles.feedback} variant="labelLarge">{t('sharingV2.Video')}</AppText> : null}
          <MediaAction kind="camera" label={t('sharingV2.capture')} disabled={busy} onPress={() => pick('Camera')} />
          <MediaAction kind="gallery" label={t('sharingV2.galleryChoice')} disabled={busy} onPress={() => pick('Gallery')} />
          {feedback}
          {asset ? <AppButton title={t(error === 'awaitingConfirmation' ? 'sharingV2.checkStatus' : 'sharingV2.send')} loading={busy} onPress={send} /> : null}
        </MediaSheet>
      ) : panel === 'Location' ? (
        <Modal animationType="none" onRequestClose={close}>
          <ScreenContainer scroll style={styles.entrySurface} contentContainerStyle={styles.fullContent} accessibilityViewIsModal>
            <View style={styles.heading}>
              <AppText variant="titleLarge" style={styles.headingText}>{t('sharingV2.shareLocation')}</AppText>
              <ChatToolButton kind="close" label={t('sharingV2.close')} onPress={close} />
            </View>
            {locationCard}
            <AppButton title={t('sharingV2.refreshLocation')} variant="text" loading={busy} onPress={() => chooseLocation()} />
            <View style={styles.row}>
              {[0, 1, 5, 15].map(value => (
                <AppButton key={value} variant={value === minutes ? 'secondary' : 'outlined'}
                  accessibilityState={{ selected: value === minutes }}
                  title={value === 0 ? t('sharingV2.once') : value + ' ' + t('sharingV2.minutes')}
                  disabled={busy || (!!live && value !== 0)} onPress={() => { setMinutes(value); setConsent(false); }} />
              ))}
            </View>
            {minutes > 0 ? <AppText variant="labelSmall" color={colors.textSecondary}>
              {t('sharingV2.foregroundShort')}
            </AppText> : null}
            <Pressable accessibilityRole="checkbox" accessibilityLabel={t('sharingV2.confirmLocation')}
              accessibilityState={{ checked: consent, disabled: busy || !fix }} disabled={busy || !fix}
              onPress={() => setConsent(v => !v)} style={styles.consent}>
              <View accessible={false} style={[styles.checkbox, consent && styles.checked]}>
                {consent ? <View style={styles.checkmark} /> : null}
              </View>
              <AppText variant="bodyMedium" style={styles.consentText}>{t('sharingV2.confirmLocation')}</AppText>
            </Pressable>
            {feedback}
            <AppButton title={t(error === 'awaitingConfirmation' ? 'sharingV2.checkStatus' : minutes > 0 ? 'sharingV2.start' : 'sharingV2.shareLocation')}
              loading={busy} disabled={!authorized || !fix || !consent} onPress={send} />
          </ScreenContainer>
        </Modal>
      ) : null}
    </>
  ) : null;
  return {
    open: visible ? open : undefined,
    openMessage: visible ? openMessage : undefined,
    previews: visible ? previews : {},
    cards: visible ? { locations: locationCards, liveMessageId: live?.id, stopLive: live ? stop : undefined } : undefined,
    controls,
  };
}
const styles = StyleSheet.create({
  entrySurface: { backgroundColor: colors.surface },
  fullContent: { padding: 20, gap: 14 },
  heading: { flexDirection: 'row', alignItems: 'center' },
  headingText: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  feedback: { paddingHorizontal: 6, paddingVertical: 8 },
  locationCard: { backgroundColor: colors.background, padding: 12, borderRadius: 16, gap: 8 },
  consent: { minHeight: 48, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  consentText: { flex: 1 },
  checkbox: { width: 22, height: 22, borderWidth: 1.5, borderColor: colors.primary,
    borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary },
  checkmark: { width: 10, height: 6, borderColor: colors.onPrimary, borderLeftWidth: 2,
    borderBottomWidth: 2, transform: [{ rotate: '-45deg' }] },
});
