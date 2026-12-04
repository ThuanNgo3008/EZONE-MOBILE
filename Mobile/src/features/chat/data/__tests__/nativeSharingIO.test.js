/* eslint-env jest */
import { NativeModules, PermissionsAndroid } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { createNativeSharingIO, pickAndroidMedia } from '../nativeSharingIO';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: { SecureSharing: {
    capturePhoto: jest.fn(),
    prepare: jest.fn(),
    releaseCapture: jest.fn(),
  } },
  PermissionsAndroid: {
    PERMISSIONS: { CAMERA: 'camera', ACCESS_FINE_LOCATION: 'fine', ACCESS_COARSE_LOCATION: 'coarse' },
    RESULTS: { GRANTED: 'granted' },
    request: jest.fn(),
  },
}));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn() }));

const native = NativeModules.SecureSharing;
const uri = 'file:///private/ezone-capture-owner.jpg';

beforeEach(() => jest.resetAllMocks());

test('denial never opens Camera2 and a later permission grant can reach the capture screen', async () => {
  PermissionsAndroid.request.mockResolvedValueOnce('denied').mockResolvedValueOnce('granted');
  native.capturePhoto.mockResolvedValue(null);
  await expect(pickAndroidMedia('Camera', 'back', {}, 'en')).rejects.toMatchObject({ code: 'sharing_permission' });
  expect(native.capturePhoto).not.toHaveBeenCalled();
  await expect(createNativeSharingIO().pick('Camera', { language: 'vi' })).resolves.toBeNull();
  expect(native.capturePhoto).toHaveBeenCalledWith(false, false, {
    close: 'Đóng',
    capture: 'Chụp ảnh',
    switchCamera: 'Đổi máy ảnh',
    loading: 'Đang mở máy ảnh…',
  });
  expect(native.prepare).not.toHaveBeenCalled();
});

test('only a real returned draft goes to image preparation and the capture file is always released', async () => {
  PermissionsAndroid.request.mockResolvedValue('granted');
  native.capturePhoto.mockResolvedValue({ uri, type: 'image/jpeg', facing: 'front' });
  native.prepare.mockResolvedValueOnce({ uri: 'file:///private/ezone-share-draft.jpg', kind: 'Image' });
  const io = createNativeSharingIO();
  await expect(io.pick('Camera', { facing: 'front' })).resolves.toMatchObject({ kind: 'Image', facing: 'front' });
  expect(native.capturePhoto).toHaveBeenCalledWith(true, false, expect.any(Object));
  expect(native.prepare).toHaveBeenCalledWith(uri, 'Image', 'image/jpeg');
  native.prepare.mockRejectedValueOnce(new Error('bad file'));
  await expect(io.pick('Camera')).rejects.toThrow('bad file');
  expect(native.releaseCapture.mock.calls).toEqual([[uri], [uri]]);
});

test('cancelled Gallery does not launch Camera2, request camera permission or prepare a file', async () => {
  launchImageLibrary.mockResolvedValue({ didCancel: true });
  await expect(createNativeSharingIO().pick('Gallery')).resolves.toBeNull();
  expect(launchImageLibrary).toHaveBeenCalledWith(expect.objectContaining({ mediaType: 'mixed', selectionLimit: 1 }));
  expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  expect(native.capturePhoto).not.toHaveBeenCalled();
  expect(native.prepare).not.toHaveBeenCalled();
});
