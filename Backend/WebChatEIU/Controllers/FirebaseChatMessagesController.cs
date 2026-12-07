using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Services;

namespace WebChatEIU.Controllers
{
    [ApiController]
    [Route("api/firebase-chat-messages")]
    [Authorize(Policy = "FirebaseUser")]
    public class FirebaseChatMessagesController : ControllerBase
    {
        private readonly FirebaseChatMessageService _messageService;
        private readonly FirebaseUserService _userService;
        private readonly ModerationService _moderationService;
        private readonly FirebaseChatRoomService _roomService;
        private readonly FirebaseChatMessageDispatcher _dispatcher;

        public FirebaseChatMessagesController(
            FirebaseChatMessageService messageService,
            FirebaseUserService userService,
            FirebaseChatRoomService roomService,
            ModerationService moderationService,
            FirebaseChatMessageDispatcher dispatcher)
        {
            _messageService = messageService;
            _userService = userService;
            _roomService = roomService;
            _moderationService = moderationService;
            _dispatcher = dispatcher;
        }

        [HttpPost]
        public async Task<IActionResult> SendMessage(
            [FromBody] SendFirebaseMessageRequest request)
        {
            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId) ||
                HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]
                    is not FirebaseBearerSession.Session session || session.Uid != currentUserId)
            {
                return Unauthorized();
            }

            var currentUser = await _userService.ReadCallerAsync(
                HttpContext, currentUserId, HttpContext.RequestAborted);

            if (currentUser == null ||
                !currentUser.IsActive ||
                currentUser.IsBanned ||
                currentUser.IsDeleted)
            {
                return Forbid();
            }

            if (string.IsNullOrWhiteSpace(request.RoomId) ||
                string.IsNullOrWhiteSpace(request.Content) ||
                request.Content.Length > 2000)
            {
                return BadRequest("Invalid message.");
            }

            if (_moderationService.IsSensitive(request.Content))
            {
                return BadRequest(
                    "Message contains prohibited content.");
            }

            try
            {
                if (request.IdempotencyKey is not null &&
                    !System.Text.RegularExpressions.Regex.IsMatch(request.IdempotencyKey, "^[a-f0-9]{32}$"))
                    return BadRequest(new { code = "invalid_idempotency_key" });

                var message = await _dispatcher.SendAsync(request.RoomId,
                    new(session.Uid, session.AuthenticatedAt, session.ExpiresAt), request.Content,
                    HttpContext.RequestAborted, request.IdempotencyKey);

                return Ok(new
                {
                    message.MessageId,
                    message.SenderRole,
                    message.Content,
                    message.CreatedAt
                });
            }
            catch (ModerationRejectedException error)
            {
                return StatusCode(error.Code == "chat_restricted" ? 423 : error.Code == "moderation_unavailable" ? 503 : 422,
                    new { code = error.Code, caseId = error.CaseId, rejected = true });
            }
            catch (FirebaseMessageIdempotencyConflictException)
            {
                return Conflict(new { code = "idempotency_conflict" });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException ex)
            {
                if (ex.Message == "Room not found.")
                {
                    return NotFound(ex.Message);
                }

                return Conflict(ex.Message);
            }
        }

        [HttpPost("{roomId}/read")]
        public async Task<IActionResult> MarkRead(
            string roomId,
            [FromBody] MarkFirebaseMessageReadRequest? request,
            CancellationToken cancellationToken)
        {
            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId) ||
                HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]
                    is not FirebaseBearerSession.Session session ||
                session.Uid != currentUserId)
            {
                return Unauthorized();
            }

            if (string.IsNullOrWhiteSpace(roomId) ||
                request == null ||
                string.IsNullOrWhiteSpace(request.ObservedLastMessageId))
            {
                return BadRequest("Invalid read request.");
            }

            var currentUser = await _userService.ReadCallerAsync(HttpContext, currentUserId, cancellationToken);

            if (currentUser == null ||
                !currentUser.IsActive ||
                currentUser.IsBanned ||
                currentUser.IsDeleted)
            {
                return Forbid();
            }

            try
            {
                bool markedRead = await _messageService.MarkReadAsync(
                    roomId,
                    currentUserId,
                    request.ObservedLastMessageId,
                    cancellationToken
                );

                return Ok(new
                {
                    markedRead
                });
            }
            catch (ArgumentException)
            {
                return BadRequest("Invalid read request.");
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException)
            {
                return NotFound("Room not found.");
            }
        }

        [HttpGet("{roomId}")]
        public async Task<IActionResult> GetMessages(
            string roomId,
            [FromQuery] int pageSize = 20,
            [FromQuery] string? cursor = null)
        {
            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId))
            {
                return Unauthorized();
            }

            var currentUser = await _userService.ReadCallerAsync(
                HttpContext, currentUserId, HttpContext.RequestAborted);

            if (currentUser == null ||
                !currentUser.IsActive ||
                currentUser.IsBanned ||
                currentUser.IsDeleted)
            {
                return Forbid();
            }

            try
            {
                var result = await _messageService.GetMessagesAsync(
                    roomId,
                    currentUserId,
                    pageSize,
                    cursor);

                return Ok(new
                {
                    Messages = result.Messages.Select(message => new
                    {
                        message.MessageId,

                        SenderRole = message.SenderId == result.User1Id
                            ? "User1"
                            : "User2",

                        Content = message.Recalled ? "" : message.Content,
                        message.Kind, message.Version, message.Recalled, EditedAt = message.EditedAt?.ToDateTime(), RecalledAt = message.RecalledAt?.ToDateTime(),
                        CreatedAt = message.CreatedAt.ToDateTime()
                    }),
                    result.NextCursor,
                    HasMore = result.NextCursor != null
                });
            }
            catch (ArgumentException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException)
            {
                return NotFound("Room not found.");
            }
        }

        [HttpGet("{roomId}/{messageId}")]
        public async Task<IActionResult> GetMessage(string roomId, string messageId)
        {
            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId) ||
                HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]
                    is not FirebaseBearerSession.Session session || session.Uid != currentUserId)
                return Unauthorized();

            var currentUser = await _userService.ReadCallerAsync(
                HttpContext, currentUserId, HttpContext.RequestAborted);
            if (currentUser == null || !currentUser.IsActive || currentUser.IsBanned || currentUser.IsDeleted)
                return Forbid();

            try
            {
                var result = await _messageService.GetMessageAsync(
                    roomId, currentUserId, messageId, HttpContext.RequestAborted);
                if (result.Message is null) return NotFound();

                var message = result.Message;
                return Ok(new
                {
                    message.MessageId,
                    SenderRole = message.SenderId == result.User1Id ? "User1" : "User2",
                    Content = message.Recalled ? "" : message.Content,
                    message.Kind, message.Version, message.Recalled,
                    EditedAt = message.EditedAt?.ToDateTime(),
                    RecalledAt = message.RecalledAt?.ToDateTime(),
                    CreatedAt = message.CreatedAt.ToDateTime()
                });
            }
            catch (ArgumentException)
            {
                return BadRequest("Invalid message request.");
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException)
            {
                return NotFound("Room not found.");
            }
        }

    }

    public class SendFirebaseMessageRequest
    {
        public string RoomId { get; set; } = string.Empty;

        public string Content { get; set; } = string.Empty;

        public string? IdempotencyKey { get; set; }
    }

    public class MarkFirebaseMessageReadRequest
    {
        public string ObservedLastMessageId { get; set; } = string.Empty;
    }
}
