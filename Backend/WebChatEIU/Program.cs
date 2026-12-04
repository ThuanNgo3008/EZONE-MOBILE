
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using FirebaseAdmin;
using FirebaseAdmin.Auth;
using Google.Apis.Auth.OAuth2;
using Google.Cloud.Firestore;
using Google.Cloud.Firestore.V1;
using WebChatEIU.Hubs;
using WebChatEIU.Services;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using System.Threading.RateLimiting;

namespace WebChatEIU
{
    public class Program
    {
        private const string FirebaseProject = "ezone-afa80";

        public static void Main(string[] args)
        {
            if (!string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FIREBASE_AUTH_EMULATOR_HOST")) ||
                !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST")))
            {
                throw new InvalidOperationException("The real Firebase host cannot start with emulator settings. Use the guarded Local Demo host.");
            }
            if (args.Length > 0 && args[0] is "--audit-chat-inbox" or "--backfill-chat-inbox")
            {
                if (args.Length != 3 || args[1] != "--max-docs" ||
                    !int.TryParse(args[2], out var limit) || limit is < 1 or > 1000)
                {
                    Console.Error.WriteLine("Specify --max-docs N (1–1000) before scanning Cloud Firestore.");
                    Environment.ExitCode = 2;
                    return;
                }
                using var logging = LoggerFactory.Create(options => options.AddSimpleConsole());
                using var budgetFile = FirestoreDemoBudgetFile.Open(FirebaseProject);
                using var operation = FirestoreReadGuard.Enter("InboxMaintenance");
                try
                {
                    FirebaseChatInboxBackfill.RunAsync(CreateFirestore(logging, demo: true, budgetFile),
                        apply: args[0] == "--backfill-chat-inbox", limit, CancellationToken.None).GetAwaiter().GetResult();
                }
                catch (FirestoreQuotaException)
                {
                    Console.Error.WriteLine("Firestore quota paused the scan. Check quota before running again.");
                    Environment.ExitCode = 3;
                }
                return;
            }
            var builder = WebApplication.CreateBuilder(args);
            var cloudDemo = builder.Configuration.GetValue<bool>("CloudDemo:Enabled");
            if (cloudDemo)
            {
                builder.Configuration.AddUserSecrets<Program>(optional: true);
                builder.Configuration.AddEnvironmentVariables();
                if (!builder.Environment.IsProduction() ||
                    builder.Configuration.GetSection("Kestrel:Endpoints").GetChildren().Any())
                    throw new InvalidOperationException("Use the dedicated loopback-only real Firebase demo launcher.");
                var certificate = builder.Configuration["CloudDemo:TlsPfx"];
                var password = builder.Configuration["CloudDemo:TlsPassword"];
                if (!File.Exists(certificate) || string.IsNullOrEmpty(password))
                    throw new InvalidOperationException("A development HTTPS certificate is required for the real Firebase demo.");
                builder.WebHost.ConfigureKestrel(options => options.ListenLocalhost(5443,
                    endpoint => endpoint.UseHttps(certificate!, password)));
            }
            // ===========================
            // FIREBASE ADMIN SDK
            // ===========================
            if (FirebaseApp.DefaultInstance == null)
            {
                FirebaseApp.Create(new AppOptions
                {
                    Credential = GoogleCredential.GetApplicationDefault(),
                    ProjectId = FirebaseProject
                });
            }

            // ===========================
            // FIREBASE FIRESTORE
            // ===========================
            using var demoBudgetFile = cloudDemo ? FirestoreDemoBudgetFile.Open(FirebaseProject) : null;
            builder.Services.AddSingleton(services =>
                CreateFirestore(services.GetRequiredService<ILoggerFactory>(), cloudDemo, demoBudgetFile));

            builder.Services.AddSingleton(FirebaseAuth.DefaultInstance);
            // The Cloud demo must not sweep other users' reservations or rooms.
            if (!cloudDemo) builder.Services.AddHostedService<FirebaseRoomExpirationWorker>();
            builder.Services.AddScoped<IEmailService, EmailService>();
            AddApiServices(builder.Services);

            var app = builder.Build();
            // Validate the durable demo budget before serving a healthy status.
            if (cloudDemo) _ = app.Services.GetRequiredService<FirestoreDb>();
            ConfigureApiPipeline(app);
            app.Run();
        }

        private static FirestoreDb CreateFirestore(ILoggerFactory logging, bool demo, FirestoreDemoBudgetFile? budgetFile)
        {
            var settings = FirestoreSettings.GetDefault();
            settings.Interceptor = new FirestoreReadGuard(
                logging.CreateLogger<FirestoreReadGuard>(), TimeProvider.System, demo, budgetFile);
            return FirestoreDb.Create(FirebaseProject, new FirestoreClientBuilder { Settings = settings }.Build());
        }

        public static void AddApiServices(IServiceCollection services)
        {
            services.AddMemoryCache();
            services.AddSingleton<CloudDemoAccounts>();
            services.AddScoped<FirebaseTokenService>();
            services.AddScoped<FirebaseMatchEligibilityService>();
            services.AddScoped<FirebaseAuthService>();
            services.AddScoped<FirebaseUserService>();
            services.AddScoped<FirebaseChatRoomService>();
            services.AddScoped<FirebaseChatMessageService>();
            services.AddScoped<IFirebaseChatMessageWriter>(services => services.GetRequiredService<FirebaseChatMessageService>());
            services.AddSingleton<IFirebaseChatMessageNotifier, FirebaseChatMessageNotifier>();
            services.AddSingleton<FirebaseChatPush>();
            services.AddScoped<FirebaseChatMessageDispatcher>();
            services.AddScoped<FirebaseMatchHistoryService>();
            services.AddScoped<FirebaseTemporaryMessageCleanupService>();
            services.AddScoped<FirebaseReportService>();
            services.AddScoped<FirebaseMatchReservationService>();
            services.AddScoped<FirebaseRandomMatchQueueService>();
            services.AddScoped<ISmartMatchInference, LocalSmartMatchInference>();
            services.AddScoped<FirebaseSmartMatchService>();
            services.AddScoped<ITextModerationInference, LocalTextModerationInference>();
            services.AddScoped<FirebaseTextModerationService>();
            services.AddScoped<FirebaseAdminModerationService>();
            services.AddScoped<FirebaseIdentityRevealService>();
            services.AddScoped<FirebaseMessageMutationService>();
            services.AddSingleton<PrivateMediaFiles>();
            services.AddScoped<FirebaseSharingService>();
            services.AddHostedService<SharingCleanupWorker>();
            services.AddScoped<Microsoft.AspNetCore.Authorization.IAuthorizationHandler, FirebaseAccessPolicy>();
            services.AddSingleton<Microsoft.AspNetCore.Authorization.IAuthorizationMiddlewareResultHandler, FirebaseAccessResultHandler>();

            // ===========================
            // SERVICES
            // ===========================
            services.AddControllers(options => options.Filters.Add<FirebaseEnforcementExceptionFilter>());
            services.AddSignalR(options => options.AddFilter<FirestoreHubFilter>());
            services.AddSingleton<FirebaseChatConnections>();
            services.AddHostedService(services => services.GetRequiredService<FirebaseChatConnections>());
            services.AddSingleton<FirebaseCallSignaling>();
            services.AddHostedService(services => services.GetRequiredService<FirebaseCallSignaling>());

            services.AddSingleton<ModerationService>();

            // ===========================
            // RATE LIMITING
            // ===========================
            services.AddRateLimiter(options =>
            {
                options.RejectionStatusCode =
                    StatusCodes.Status429TooManyRequests;

                options.AddPolicy("ChatPush", context =>
                    RateLimitPartition.GetFixedWindowLimiter(
                        context.User.FindFirst("user_id")?.Value ?? "unknown",
                        _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = 20,
                            Window = TimeSpan.FromHours(1),
                            QueueLimit = 0,
                            AutoReplenishment = true
                        }));

                options.AddPolicy("Registration", context =>
                    RateLimitPartition.GetFixedWindowLimiter(
                        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                        _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = 10,
                            Window = TimeSpan.FromMinutes(15),
                            QueueLimit = 0,
                            AutoReplenishment = true
                        }));

                options.AddPolicy("ResendVerification", context =>
                    RateLimitPartition.GetFixedWindowLimiter(
                        partitionKey:
                            context.Connection.RemoteIpAddress?.ToString()
                            ?? "unknown",
                        factory: _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = 3,
                            Window = TimeSpan.FromMinutes(15),
                            QueueLimit = 0,
                            AutoReplenishment = true
                        }));
            });

            // ===========================
            // CORS
            // ===========================
            services.AddCors(options =>
            {
                options.AddPolicy("AllowReactApp", policy =>
                {
                    policy.WithOrigins("http://localhost:3000")
                          .AllowAnyHeader()
                          .AllowAnyMethod()
                          .AllowCredentials();
                });
            });

            // ===========================
            // AUTHENTICATION
            // ===========================
            services
                .AddAuthentication("Firebase")
                .AddJwtBearer("Firebase", options =>
                {
                    options.Authority =
                        $"https://securetoken.google.com/{FirebaseProject}";

                    options.RequireHttpsMetadata = true;
                    options.MapInboundClaims = false;


                    options.Events = new JwtBearerEvents
                    {
                        OnTokenValidated = FirebaseBearerSession.ValidateAsync,
                        OnChallenge = FirebaseBearerSession.ChallengeAsync,
                        OnMessageReceived = context =>
                        {
                            var accessToken =
                                context.Request.Query["access_token"];

                            var path = context.HttpContext.Request.Path;

                            if (!string.IsNullOrEmpty(accessToken) &&
                                path.StartsWithSegments(FirebaseChatHub.Route))
                            {
                                context.Token = accessToken;
                            }

                            return Task.CompletedTask;
                        }
                    };


                    options.TokenValidationParameters =
                        new TokenValidationParameters
                        {
                            ValidateIssuer = true,
                            ValidIssuer =
                                "https://securetoken.google.com/ezone-afa80",

                            ValidateAudience = true,
                            ValidAudience = FirebaseProject,

                            ValidateLifetime = true,
                            ValidateIssuerSigningKey = true,

                            NameClaimType = "user_id"
                        };
                });

            // ===========================
            // AUTHORIZATION
            // ===========================
            services.AddAuthorization(options =>
            {
                // Firebase authentication policy
                options.AddPolicy("FirebaseUser", policy =>
                {
                    policy.AddAuthenticationSchemes("Firebase");
                    policy.RequireAuthenticatedUser();
                    policy.AddRequirements(new FirebaseAccessRequirement("Social"));
                });
                foreach (var entry in new[] { (FirebaseAccessPolicy.Support,"Support"), (FirebaseAccessPolicy.Moderator,"Review"), (FirebaseAccessPolicy.Enforcer,"Enforce") })
                    options.AddPolicy(entry.Item1, policy => policy.AddAuthenticationSchemes("Firebase").RequireAuthenticatedUser().AddRequirements(new FirebaseAccessRequirement(entry.Item2)));
            });

            // ===========================
            // SWAGGER
            // ===========================
            services.AddEndpointsApiExplorer();

            services.AddSwaggerGen(options =>
            {
                options.SwaggerDoc("v1", new OpenApiInfo
                {
                    Title = "EZone API",
                    Version = "v1"
                });

                options.AddSecurityDefinition(
                    "Bearer",
                    new OpenApiSecurityScheme
                    {
                        Name = "Authorization",
                        Type = SecuritySchemeType.Http,
                        Scheme = "bearer",
                        BearerFormat = "JWT",
                        In = ParameterLocation.Header,
                        Description = "Enter Firebase ID Token"
                    });

                options.AddSecurityRequirement(
                    new OpenApiSecurityRequirement
                    {
                        {
                            new OpenApiSecurityScheme
                            {
                                Reference = new OpenApiReference
                                {
                                    Type = ReferenceType.SecurityScheme,
                                    Id = "Bearer"
                                }
                            },
                            Array.Empty<string>()
                        }
                    });
            });
        }

        public static void ConfigureApiPipeline(WebApplication app)
        {
            // ===========================
            // MIDDLEWARE
            // ===========================
            if (app.Environment.IsDevelopment()
                || app.Environment.EnvironmentName == "Docker")
            {
                app.UseSwagger();
                app.UseSwaggerUI();
            }

            app.UseHttpsRedirection();
            app.UseStaticFiles();

            app.UseRouting();

            app.Use(async (context, next) =>
            {
                var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText;
                var method = context.Request.Method is "GET" or "POST" or "PUT" or "DELETE" or "PATCH" or "HEAD"
                    ? context.Request.Method : "OTHER";
                using var operation = FirestoreReadGuard.Enter($"{method} {route ?? "unmapped"}");
                try { await next(context); }
                catch (FirestoreQuotaException error) when (!context.Response.HasStarted)
                {
                    context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                    context.Response.Headers.RetryAfter = error.RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
                    await context.Response.WriteAsJsonAsync(new { code = FirestoreQuotaException.ErrorCode, error.RetryAfterSeconds });
                }
            });

            app.UseCors("AllowReactApp");

            app.UseAuthentication();
            app.UseRateLimiter();
            app.UseAuthorization();

            // ===========================
            // ENDPOINTS
            // ===========================
            app.MapGet("/healthz", () => Results.NoContent()).AllowAnonymous();
            app.MapControllers();
            app.MapHub<FirebaseChatHub>(FirebaseChatHub.Route, options =>
                options.CloseOnAuthenticationExpiration = true);
        }
    }
}
