import {
  NativeModules,
  DeviceEventEmitter,
  Linking,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { translate } from '../../../shared/i18n/core';

const sharingError = code => Object.assign(new Error('Sharing unavailable'), { code });
const locationPermissions = [
  PermissionsAndroid?.PERMISSIONS?.ACCESS_FINE_LOCATION,
  PermissionsAndroid?.PERMISSIONS?.ACCESS_COARSE_LOCATION,
];

export async function pickAndroidMedia(kind, facing = 'back', options = {}, language) {
  if (kind === 'Camera') {
    const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (permission !== PermissionsAndroid.RESULTS.GRANTED) throw sharingError('sharing_permission');
    const camera = NativeModules?.SecureSharing;
    if (!camera?.capturePhoto) throw sharingError('sharing_camera');
    return camera.capturePhoto(facing === 'front', options.includeBase64 === true, {
      close: translate(language, 'sharingV2.close'),
      capture: translate(language, 'sharingV2.capture'),
      switchCamera: translate(language, 'sharingV2.changeFacing'),
      loading: translate(language, 'sharingV2.cameraLoading'),
    });
  }
  const picker = require('react-native-image-picker');
  const result = await picker.launchImageLibrary({
    mediaType: kind === 'Gallery' ? 'mixed' : kind === 'Video' ? 'video' : 'photo',
    selectionLimit: 1, includeExtra: false, ...options,
  });
  if (result?.didCancel) return null;
  const asset = result?.assets?.[0];
  if (result?.errorCode || !asset?.uri) throw sharingError('sharing_file');
  return asset;
}
export function createNativeSharingIO() {
  const native = NativeModules?.SecureSharing;
  if (Platform.OS !== 'android' || !native) return null;
  const locationAccess = async () => {
    if (!(await native.locationServicesEnabled())) return 'disabled';
    const permission = await Promise.all(locationPermissions.map(p => PermissionsAndroid.check(p)));
    return permission.some(Boolean) ? 'ready' : 'permission';
  };
  const transfer = async ({ url, token, uri, upload, onProgress, signal }) => {
    const operation =
      'transfer-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    const listener = DeviceEventEmitter.addListener(
      'sharingProgress',
      event => {
        if (event.operation === operation && !signal?.aborted)
          onProgress?.(Math.max(0, Math.min(1, event.progress)));
      },
    );
    const cancel = () => native.cancel(operation);
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      if (signal?.aborted) throw new Error('aborted');
      const result = await native.transfer(
        url,
        token,
        uri || '',
        operation,
        !!upload,
      );
      if (signal?.aborted) {
        if (result.uri) native.release(result.uri);
        throw new Error('aborted');
      }
      return result;
    } finally {
      listener.remove();
      signal?.removeEventListener('abort', cancel);
    }
  };
  transfer.release = uri => native.release(uri);
  return {
    transfer,
    release: uri => native.release(uri),
    clear: () => native.clear(),
    play: uri => native.play(uri),
    closeViewer: () => native.closeViewer(),
    stopLocation: () => native.stopLocation(),
    locationAccess,
    openLocationSettings: () => Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS'),
    async pick(kind, { facing = 'back', language } = {}) {
      const asset = await pickAndroidMedia(kind, facing, undefined, language);
      if (!asset) return null;
      try {
        const prepared = await native.prepare(
          asset.uri,
          kind === 'Video' || asset.type?.startsWith('video/') ? 'Video' : 'Image',
          asset.type || '',
        );
        return { ...prepared, facing: asset.facing };
      } finally {
        if (kind === 'Camera') native.releaseCapture(asset.uri);
      }
    },
    async locate(requestPermission = true) {
      const access = await locationAccess();
      if (access === 'disabled') throw sharingError('sharing_location_disabled');
      if (access === 'permission') {
        if (!requestPermission) throw sharingError('sharing_permission');
        const grants = await PermissionsAndroid.requestMultiple(locationPermissions);
        if (!Object.values(grants).includes(PermissionsAndroid.RESULTS.GRANTED))
          throw sharingError('sharing_permission');
      }
      return native.currentLocation();
    },
  };
}
