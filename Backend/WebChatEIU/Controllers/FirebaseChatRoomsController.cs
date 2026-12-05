using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Services;
using WebChatEIU.Models.Firestore;
using WebChatEIU.DTOs;
using Grpc.Core;

namespace WebChatEIU.Controllers
{
    [ApiController]
    [Route("api/firebase-chat-rooms")]
    [Authorize(Policy = "FirebaseUser")]
    public class FirebaseChatRoomsController : ControllerBase
    {
        private readonly FirebaseChatRoomService _chatRoomService;
        private readonly FirebaseUserService _userService;
        private readonly FirebaseReportService _reportService;
        private readonly FirebaseTemporaryMessageCleanupService _cleanupService;
        private readonly IWebHostEnvironment _environment;

        public FirebaseChatRoomsController(
            FirebaseChatRoomService chatRoomService,
            FirebaseUserService userService,
            FirebaseReportService reportService,
            FirebaseTemporaryMessageCleanupService cleanupService,
            IWebHostEnvironment environment)
        {
            _chatRoomService = chatRoomService;
            _userService = userService;
            _reportService = reportService;
            _cleanupService = cleanupService;
            _environment = environment;
        }

        [HttpPost("test-create")]
        public async Task<IActionResult> TestCreateRoom(
            [FromBody] TestCreateRoomRequest request)
        {
            if (!_environment.IsDevelopment())
            {
                return NotFound();
            }

            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId))
            {
                return Unauthorized();
            }

            if (string.IsNullOrWhiteSpace(request.PartnerUserId) ||
                currentUserId == request.PartnerUserId)
            {
                return BadRequest("Invalid partner.");
            }

            var currentUser = await _userService.GetByIdAsync(currentUserId);
            var partner = await _userService.GetByIdAsync(request.PartnerUserId);

            if (currentUser == null || partner == null ||
                !currentUser.IsActive || currentUser.IsBanned || currentUser.IsDeleted ||
                !partner.IsActive || partner.IsBanned || partner.IsDeleted)
            {
                return BadRequest("Users must be active.");
            }


            var room = await _chatRoomService.CreateRoomAsync(
                    currentUserId,
                    request.PartnerUserId,
                    "Anonymous Fox",
                    "Anonymous Panda"
                );


            return Ok(new
            {
                room.RoomId,
                room.User1Id,
                room.User2Id,
                room.Status,
                room.MatchMode
            });
        }

        [HttpGet]
        public async Task<IActionResult> ListRooms(
            [FromServices] FirebaseConversationLabels conversationLabels,
            [FromQuery] int pageSize = 20,
            [FromQuery] string? cursor = null,
            CancellationToken cancellationToken = default)
        {
            var uid = User.FindFirst("user_id")?.Value;
            if (string.IsNullOrWhiteSpace(uid))
                return Unauthorized();

            try
            {
                var user = await _userService.ReadCallerAsync(HttpContext, uid, cancellationToken);
                if (!FirebaseMatchEligibilityService.HasEligibleProfile(user))
                    return Forbid();

                var (rooms, nextCursor) = await _chatRoomService.ListForMemberAsync(
                    uid, pageSize, cursor, cancellationToken);
                var labels = await conversationLabels.LoadAsync(uid, rooms, cancellationToken);
                Response.Headers.CacheControl = "private, no-store";
                return Ok(new
                {
                    Rooms = rooms.Select(room =>
                    {
                        var isUser1 = room.User1Id == uid;
                        return new
                        {
                            room.RoomId,
                            ConversationCode = labels[room.RoomId].Code,
                            PrivateNickname = labels[room.RoomId].Nickname,
                            room.Status,
                            CreatedAt = room.CreatedAt.ToDateTime(),
                            LastActivityAt = room.UpdatedAt.ToDateTime(),
                            LastMessageAt = room.LastMessageAt?.ToDateTime(),
                            // Never expose the content of a recalled message.
                            LastMessageText =
                                room.LastMessageAt.HasValue && !room.LastMessageRecalled
                                    ? room.LastMessageText
                                    : null,

                            LastMessageRecalled =
                                room.LastMessageAt.HasValue && room.LastMessageRecalled,

                            LastMessageSenderRole =
                                room.LastMessageSenderRole is "User1" or "User2"
                                    ? room.LastMessageSenderRole
                                    : null,

                            UnreadCount = Math.Max(
                                0L,
                                isUser1
                                    ? room.User1UnreadCount
                                    : room.User2UnreadCount
                            ),

                            MyRole = isUser1 ? "User1" : "User2",
                            // A discovery hint only. The private Reveal resource authorizes the name.
                            RevealAvailable = room.Status == "Active" && room.IsRevealed,
                            PartnerNickname = AnonymousAnimals.ForRole(isUser1 ? room.User2Nickname : room.User1Nickname, !isUser1)
                        };
                    }),
                    NextCursor = nextCursor
                });
            }
            catch (ArgumentException)
            {
                return BadRequest(new { message = "Invalid room listing parameters." });
            }
            catch (RpcException) when (!cancellationToken.IsCancellationRequested)
            {
                return StatusCode(StatusCodes.Status503ServiceUnavailable,
                    new { message = "Room listing is temporarily unavailable." });
            }
        }

        [HttpGet("{roomId}")]
        public async Task<IActionResult> GetRoomById(string roomId, [FromServices] FirebaseSharingService sharing,
            [FromServices] FirebaseConversationLabels conversationLabels)
        {
            if (string.IsNullOrWhiteSpace(roomId))
            {
                return BadRequest("Room ID is required.");
            }

            string? currentUserId =
                User.FindFirst("user_id")?.Value
                ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? User.FindFirst("sub")?.Value;

            if (string.IsNullOrWhiteSpace(currentUserId))
            {
                return Unauthorized();
            }

            var currentUser = await _userService.ReadCallerAsync(HttpContext, currentUserId, HttpContext.RequestAborted);

            if (currentUser == null ||
                !currentUser.IsActive ||
                currentUser.IsBanned ||
                currentUser.IsDeleted)
            {
                return Forbid();
            }

            var room = await _chatRoomService.GetRoomByIdAsync(roomId);

            if (room == null)
            {
                return NotFound("Room not found.");
            }

            if (room.User1Id != currentUserId &&
                room.User2Id != currentUserId)
            {
                return Forbid();
            }

            var label = (await conversationLabels.LoadAsync(currentUserId, [room], HttpContext.RequestAborted))[roomId];
            Response.Headers.CacheControl = "private, no-store";
            return Ok(new
            {
                room.RoomId,
                ConversationCode = label.Code,
                PrivateNickname = label.Nickname,
                room.Status,
                room.MatchMode,
                room.Purpose,
                room.AffinityScore,
                room.IsRevealed,
                SharingEnabled = sharing.IsEnabled,

                MyRole = room.User1Id == currentUserId ? "User1" : "User2",

                MyNickname = AnonymousAnimals.ForRole(room.User1Id == currentUserId ? room.User1Nickname : room.User2Nickname, room.User1Id == currentUserId),

                PartnerNickname = AnonymousAnimals.ForRole(room.User1Id == currentUserId ? room.User2Nickname : room.User1Nickname, room.User2Id == currentUserId),

                room.TemporaryEndsAt,
                room.DecisionEndsAt
            });
        }

        public sealed record SaveNicknameRequest(
            [System.ComponentModel.DataAnnotations.Required(AllowEmptyStrings = true)] string Nickname);

        [HttpPut("{roomId}/nickname")]
        public async Task<IActionResult> SaveNickname(string roomId, [FromBody] SaveNicknameRequest request,
            [FromServices] FirebaseConversationLabels labels, CancellationToken stop)
        {
            Response.Headers.CacheControl = "private, no-store";
            var uid = User.FindFirst("user_id")?.Value;
            if (string.IsNullOrWhiteSpace(uid)) return Unauthorized();
            if (!FirebaseConversationLabels.TryNormalizeNickname(request.Nickname, out var nickname))
                return BadRequest(new { code = "invalid_nickname" });
            var user = await _userService.ReadCallerAsync(HttpContext, uid, stop);
            if (!FirebaseMatchEligibilityService.HasEligibleProfile(user)) return Forbid();
            var room = await _chatRoomService.GetRoomByIdAsync(roomId, stop);
            if (room is null || (room.User1Id != uid && room.User2Id != uid)) return NotFound();
            if (room.Status is not ("Active" or "Closed")) return Conflict();
            var saved = await labels.SaveAsync(uid, room, nickname, stop);
            return Ok(new { ConversationCode = saved.Code, PrivateNickname = saved.Nickname });
        }

        [HttpGet("reports/mine")]
        public async Task<IActionResult> MyReports(int pageSize = 20, string? cursor = null,
            CancellationToken cancellationToken = default)
        {
            Response.Headers.CacheControl = "no-store";
            if (HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey] is not FirebaseBearerSession.Session session)
                return Unauthorized();
            var profile = await _userService.GetByIdAsync(session.Uid);
            if (profile is null || !profile.IsActive || profile.IsBanned || profile.IsDeleted)
                return Forbid();
            try
            {
                return Ok(await _reportService.ListForReporterAsync(session.Uid, pageSize, cursor, cancellationToken));
            }
            catch (ArgumentException) { return BadRequest(new { message = "Invalid report listing parameters." }); }
            catch (RpcException) when (!cancellationToken.IsCancellationRequested)
            {
                return StatusCode(StatusCodes.Status503ServiceUnavailable);
            }
        }

        [HttpPost("{roomId}/reports")]
        public async Task<IActionResult> CreateReport(
            string roomId,
            [FromBody] CreateFirebaseReportDto dto)
        {
            var userId = User.FindFirst("user_id")?.Value;

            if (string.IsNullOrWhiteSpace(userId))
            {
                return Unauthorized();
            }

            var user = await _userService.GetByIdAsync(userId);

            if (user == null || !user.IsActive || user.IsDeleted)
            {
                return Forbid();
            }

            try
            {
                var reportId = await _reportService.CreateReportAsync(
                    roomId,
                    userId,
                    dto.ReportType,
                    dto.Reason,
                    dto.Description,
                    dto.ReportedMessageId
                );

                return Ok(new
                {
                    reportId,
                    message = "Report submitted successfully.",
                    roomStatus = "Closed"
                });
            }
            catch (ArgumentException)
            {
                return BadRequest(new
                {
                    message = "Invalid report information."
                });
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException ex)
            {
                System.Diagnostics.Debug.WriteLine(
                    $"[FirebaseReport Error] {ex}");

                return Conflict(new
                {
                    message = "Room or reported message is unavailable."
                });
            }
        }


        [HttpPost("{roomId}/unmatch")]
        public async Task<IActionResult> UnmatchRoom(string roomId)
        {
            var userId = User.FindFirst("user_id")?.Value;

            if (string.IsNullOrWhiteSpace(userId))
            {
                return Unauthorized();
            }

            var user = await _userService.GetByIdAsync(userId);

            if (user == null ||
                !user.IsActive ||
                user.IsBanned ||
                user.IsDeleted)
            {
                return Forbid();
            }

            try
            {
                bool unmatched = await _chatRoomService
                    .UnmatchRoomAsync(roomId, userId);

                return Ok(new
                {
                    status = "Closed",
                    unmatched,
                    message = unmatched
                        ? "Connection ended successfully."
                        : "Connection was already closed."
                });
            }
            catch (ArgumentException)
            {
                return BadRequest(new
                {
                    message = "Invalid room ID."
                });
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException)
            {
                return Conflict(new
                {
                    message = "Room is unavailable for unmatching."
                });
            }
        }


        [HttpPost("{roomId}/end-chat")]
        public async Task<IActionResult> EndTemporaryChat(string roomId)
        {
            var userId = User.FindFirst("user_id")?.Value;

            if (string.IsNullOrWhiteSpace(userId))
            {
                return Unauthorized();
            }

            var user = await _userService.GetByIdAsync(userId);

            if (user == null ||
                !user.IsActive ||
                user.IsBanned ||
                user.IsDeleted)
            {
                return Forbid();
            }

            try
            {
                bool ended = await _chatRoomService
                    .EndTemporaryRoomAsync(roomId, userId);

                return Ok(new
                {
                    status = "Closed",
                    ended,
                    message = ended
                        ? "Temporary chat ended successfully."
                        : "Chat was already closed."
                });
            }
            catch (ArgumentException)
            {
                return BadRequest(new
                {
                    message = "Invalid room ID."
                });
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException)
            {
                return Conflict(new
                {
                    message = "Room is not available for ending temporary chat."
                });
            }
        }


        [HttpPost("{roomId}/test-cleanup")]
        public async Task<IActionResult> TestCleanup(string roomId)
        {
            if (!_environment.IsDevelopment())
            {
                return NotFound();
            }

            var userId = User.FindFirst("user_id")?.Value;

            if (string.IsNullOrWhiteSpace(userId))
            {
                return Unauthorized();
            }

            var user = await _userService.GetByIdAsync(userId);

            if (user == null || !user.IsActive ||
                user.IsBanned || user.IsDeleted)
            {
                return Forbid();
            }

            var room = await _chatRoomService.GetRoomByIdAsync(roomId);

            if (room == null)
            {
                return NotFound();
            }

            if (room.User1Id != userId && room.User2Id != userId)
            {
                return Forbid();
            }

            try
            {
                var deletedCount = await _cleanupService
                    .DeleteTemporaryMessagesAsync(roomId);

                return Ok(new
                {
                    roomId,
                    deletedCount,
                    message = "Temporary messages cleaned up."
                });
            }
            catch (InvalidOperationException ex)
            {
                System.Diagnostics.Debug.WriteLine(
                    $"[Cleanup Error] {ex}");

                return Conflict(new
                {
                    message = "Room is not eligible for cleanup."
                });
            }
        }



    }

    public class TestCreateRoomRequest
    {
        public string PartnerUserId { get; set; } = string.Empty;

    }

}
