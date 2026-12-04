import { requestFirebaseSessionMe } from './meTransport';
import { resolveSessionResponse } from './responses';
import { SESSION_STATES } from '../navigation/sessionContract';

export async function checkFirebaseSessionEligibility({
    baseUrl,
    idToken,
    expectedSubject,
    fetchImpl,
    renewed = false,
}) {
    // Bước 1: Gọi Backend bằng Firebase ID Token và nhận HTTP response
    const response = await requestFirebaseSessionMe({
        baseUrl,
        idToken,
        fetchImpl,
    });

    // Bước 2: Xử lý lỗi Transport khi mất mạng
    // request bị hủy hoặc không đọc được phản hồi, chúng ta giữ trạng thái không khả dụng. Hàm không tự xóa credentials.
    if (response.transportError) {
        return {
            status: SESSION_STATES.RESTORE_UNAVAILABLE,
            reason: response.transportError,
            credentialEffect: 'retain',
        };
    }

    // Bước 3: Phân loại kết quả xác thực
    return resolveSessionResponse(
        response,
        expectedSubject,
        { renewed },
    );
}
