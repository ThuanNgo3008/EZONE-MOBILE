using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using MimeKit;
using MimeKit.Utils;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace WebChatEIU.Services
{
    public class EmailService : IEmailService
    {
        private const string DefaultSmtpHost = "smtp.gmail.com";
        private const int DefaultStartTlsPort = 587;
        private const int DefaultSslPort = 465;
        private const string DefaultLocalDomain = "localhost";
        private const int DefaultTimeoutMs = 15_000;
        private const int MinTimeoutMs = 1_000;
        private const int MaxTimeoutMs = 120_000;

        private static readonly Regex ValidAsciiDomainPattern = new(
            @"^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$",
            RegexOptions.Compiled);

        internal readonly record struct SmtpEndpoint(
            string Host,
            int Port,
            SecureSocketOptions Security);

        private readonly string _gmail;
        private readonly string _appPassword;
        private readonly string _localDomain;
        private readonly int _timeoutMs;
        private readonly IReadOnlyList<SmtpEndpoint> _endpoints;
        private readonly ILogger<EmailService>? _logger;
        private readonly Func<SmtpClient> _clientFactory;

        public EmailService(
            IConfiguration configuration,
            ILogger<EmailService>? logger = null)
            : this(configuration, logger, clientFactory: null, endpointsOverride: null)
        {
        }

        internal EmailService(
            IConfiguration configuration,
            ILogger<EmailService>? logger,
            Func<SmtpClient>? clientFactory,
            IReadOnlyList<SmtpEndpoint>? endpointsOverride = null)
        {
            ArgumentNullException.ThrowIfNull(configuration);

            var rawEmail = configuration["Gmail:Email"]?.Trim();
            if (string.IsNullOrWhiteSpace(rawEmail)
                || string.Equals(rawEmail, "YOUR_GMAIL_ADDRESS", StringComparison.OrdinalIgnoreCase)
                || !MailboxAddress.TryParse(rawEmail, out var parsedSender)
                || !IsValidAddress(parsedSender.Address))
            {
                throw new InvalidOperationException("Missing or invalid Gmail:Email.");
            }

            _gmail = parsedSender.Address;

            var normalizedPassword = NormalizeAppPassword(configuration["Gmail:AppPassword"]);
            if (string.IsNullOrWhiteSpace(normalizedPassword)
                || string.Equals(normalizedPassword, "YOUR_GMAIL_APP_PASSWORD", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Missing or invalid Gmail:AppPassword.");
            }

            _appPassword = normalizedPassword;
            _localDomain = ResolveLocalDomain(configuration["Gmail:LocalDomain"]);
            _timeoutMs = ResolveTimeoutMs(configuration["Gmail:TimeoutMs"]);
            _endpoints = endpointsOverride is { Count: > 0 }
                ? endpointsOverride
                : ResolveEndpoints(configuration);
            _logger = logger;
            _clientFactory = clientFactory ?? (() => new SmtpClient());
        }

        // Hàm gửi email chung qua Gmail
        private async Task SendEmailAsync(
            string toEmail,
            string toName,
            string subject,
            string htmlBody,
            string textBody)
        {
            var normalizedToEmail = toEmail?.Trim();
            if (string.IsNullOrWhiteSpace(normalizedToEmail)
                || !MailboxAddress.TryParse(normalizedToEmail, out var recipientAddress)
                || !IsValidAddress(recipientAddress.Address))
            {
                throw new ArgumentException("Recipient email is invalid.", nameof(toEmail));
            }

            var normalizedToName = string.IsNullOrWhiteSpace(toName)
                ? "EZone User"
                : toName.Trim();

            var message = new MimeMessage();

            message.From.Add(
                new MailboxAddress("EZone Support", _gmail));

            message.To.Add(
                new MailboxAddress(normalizedToName, recipientAddress.Address));

            message.Subject = subject;
            message.MessageId = MimeUtils.GenerateMessageId(
                ExtractDomainOrDefault(_gmail, _localDomain));

            message.Body = new BodyBuilder
            {
                HtmlBody = htmlBody,
                TextBody = textBody
            }.ToMessageBody();

            Exception? lastException = null;

            for (var i = 0; i < _endpoints.Count; i++)
            {
                var endpoint = _endpoints[i];
                var hasFallback = i + 1 < _endpoints.Count;
                var stage = "Connect";
                var sent = false;

                using var client = _clientFactory();
                client.LocalDomain = _localDomain;
                client.Timeout = _timeoutMs;

                try
                {
                    await client.ConnectAsync(
                        endpoint.Host,
                        endpoint.Port,
                        endpoint.Security);

                    stage = "Authenticate";
                    await AuthenticateAsync(client);

                    stage = "Send";
                    await client.SendAsync(message);
                    sent = true;
                    return;
                }
                catch (AuthenticationException ex)
                {
                    _logger?.LogError(
                        "SMTP authentication failed at {Host}:{Port} ({Security}): {Message}. Verify Gmail:Email and the 16-character Gmail:AppPassword in .NET User Secrets.",
                        endpoint.Host,
                        endpoint.Port,
                        endpoint.Security,
                        ex.Message);
                    throw;
                }
                catch (Exception ex) when (hasFallback && ShouldFallbackOnFailure(stage, ex))
                {
                    lastException = ex;
                    _logger?.LogWarning(
                        "SMTP {Stage} failed on {Host}:{Port} ({Security}) with {ExceptionType}: {Message}. Retrying fallback endpoint.",
                        stage,
                        endpoint.Host,
                        endpoint.Port,
                        endpoint.Security,
                        ex.GetType().Name,
                        ex.Message);
                }
                catch (Exception ex)
                {
                    _logger?.LogError(
                        "SMTP {Stage} failed on {Host}:{Port} ({Security}) with {ExceptionType}: {Message}",
                        stage,
                        endpoint.Host,
                        endpoint.Port,
                        endpoint.Security,
                        ex.GetType().Name,
                        ex.Message);
                    throw;
                }
                finally
                {
                    await SafeDisconnectAsync(client, quit: sent);
                }
            }

            if (lastException != null)
            {
                throw lastException;
            }
        }

        private async Task AuthenticateAsync(SmtpClient client)
        {
            // Prefer a single explicit SASL mechanism so Gmail's immediate socket close
            // after 535 5.7.8 BadCredentials surfaces as AuthenticationException instead
            // of triggering a second AUTH LOGIN on a closed socket (SmtpProtocolException).
            if (client.AuthenticationMechanisms.Contains("PLAIN", StringComparer.OrdinalIgnoreCase))
            {
                await client.AuthenticateAsync(new SaslMechanismPlain(_gmail, _appPassword));
                return;
            }

            if (client.AuthenticationMechanisms.Contains("LOGIN", StringComparer.OrdinalIgnoreCase))
            {
                await client.AuthenticateAsync(new SaslMechanismLogin(_gmail, _appPassword));
                return;
            }

            await client.AuthenticateAsync(_gmail, _appPassword);
        }

        private static bool ShouldFallbackOnFailure(string stage, Exception ex)
        {
            if (stage is not ("Connect" or "Authenticate"))
            {
                return false;
            }

            if (stage == "Connect" && ex is SmtpCommandException or NotSupportedException)
            {
                return true;
            }

            return ex is SmtpProtocolException
                or SslHandshakeException
                or IOException
                or SocketException
                or TimeoutException;
        }

        private static async Task SafeDisconnectAsync(SmtpClient client, bool quit)
        {
            if (!client.IsConnected)
            {
                return;
            }

            try
            {
                await client.DisconnectAsync(quit);
            }
            catch
            {
                // Never mask the original SMTP exception during cleanup.
            }
        }

        internal static string NormalizeAppPassword(string? value)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return string.Empty;
            }

            var chars = value
                .Where(c => !char.IsWhiteSpace(c)
                    && c is not ('\u200B' or '\u200C' or '\u200D' or '\uFEFF'))
                .ToArray();

            return new string(chars);
        }

        internal static string ResolveLocalDomain(string? configuredDomain)
        {
            var candidate = configuredDomain?.Trim();
            if (!string.IsNullOrWhiteSpace(candidate) && ValidAsciiDomainPattern.IsMatch(candidate))
            {
                return candidate;
            }

            return DefaultLocalDomain;
        }

        internal static int ResolveTimeoutMs(string? configuredTimeoutMs)
        {
            if (int.TryParse(configuredTimeoutMs?.Trim(), out var parsed)
                && parsed >= MinTimeoutMs
                && parsed <= MaxTimeoutMs)
            {
                return parsed;
            }

            return DefaultTimeoutMs;
        }

        internal static IReadOnlyList<SmtpEndpoint> ResolveEndpoints(IConfiguration configuration)
        {
            var host = configuration["Gmail:Host"]?.Trim();
            if (string.IsNullOrWhiteSpace(host))
            {
                host = DefaultSmtpHost;
            }

            var portRaw = configuration["Gmail:Port"]?.Trim();
            var securityRaw = configuration["Gmail:SecureSocketOptions"]?.Trim();

            SecureSocketOptions? explicitSecurity = null;
            if (!string.IsNullOrWhiteSpace(securityRaw))
            {
                if (!Enum.TryParse<SecureSocketOptions>(securityRaw, ignoreCase: true, out var parsedSecurity))
                {
                    throw new InvalidOperationException(
                        $"Invalid Gmail:SecureSocketOptions value '{securityRaw}'.");
                }

                explicitSecurity = parsedSecurity;
            }

            if (!string.IsNullOrWhiteSpace(portRaw))
            {
                if (!int.TryParse(portRaw, out var explicitPort) || explicitPort is < 1 or > 65535)
                {
                    throw new InvalidOperationException(
                        $"Invalid Gmail:Port value '{portRaw}'.");
                }

                var security = explicitSecurity ?? InferSecurityForPort(explicitPort);
                return new[] { new SmtpEndpoint(host, explicitPort, security) };
            }

            if (explicitSecurity.HasValue)
            {
                var inferredPort = explicitSecurity.Value == SecureSocketOptions.SslOnConnect
                    ? DefaultSslPort
                    : DefaultStartTlsPort;
                return new[] { new SmtpEndpoint(host, inferredPort, explicitSecurity.Value) };
            }

            // Default: try STARTTLS on 587, then fall back to implicit TLS on 465
            // when a firewall, proxy, or antivirus mail shield interferes with STARTTLS.
            return new[]
            {
                new SmtpEndpoint(host, DefaultStartTlsPort, SecureSocketOptions.StartTls),
                new SmtpEndpoint(host, DefaultSslPort, SecureSocketOptions.SslOnConnect)
            };
        }

        private static SecureSocketOptions InferSecurityForPort(int port) => port switch
        {
            DefaultSslPort => SecureSocketOptions.SslOnConnect,
            DefaultStartTlsPort => SecureSocketOptions.StartTls,
            _ => SecureSocketOptions.StartTlsWhenAvailable
        };

        private static bool IsValidAddress(string? address)
        {
            if (string.IsNullOrWhiteSpace(address) || address.Any(char.IsWhiteSpace))
            {
                return false;
            }

            var at = address.IndexOf('@');
            return at > 0 && at == address.LastIndexOf('@') && at < address.Length - 1;
        }

        private static string ExtractDomainOrDefault(string address, string fallbackDomain)
        {
            var at = address.IndexOf('@');
            if (at > 0 && at < address.Length - 1)
            {
                var domain = address[(at + 1)..];
                if (ValidAsciiDomainPattern.IsMatch(domain))
                {
                    return domain;
                }
            }

            return fallbackDomain;
        }

        // Gửi link xác thực Firebase Authentication
        public async Task SendVerificationLinkAsync(
            string toEmail,
            string fullname,
            string verificationLink)
        {
            if (string.IsNullOrWhiteSpace(verificationLink))
            {
                throw new ArgumentException("Verification link is required.", nameof(verificationLink));
            }

            var displayName = string.IsNullOrWhiteSpace(fullname)
                ? "EZone User"
                : fullname.Trim();

            var safeName = WebUtility.HtmlEncode(displayName);
            var safeLink = WebUtility.HtmlEncode(verificationLink);

            var html = $"""
                <div style="font-family:Arial,sans-serif;
                            max-width:550px;
                            margin:auto;
                            padding:30px;">
                    <h2>Welcome to EZone!</h2>

                    <p>Xin chào {safeName},</p>

                    <p>
                        Cảm ơn bạn đã đăng ký EZone.
                        Vui lòng xác thực email để
                        kích hoạt tài khoản.
                    </p>

                    <p style="margin:30px 0;">
                        <a href="{safeLink}"
                           style="background:#E91E63;
                                  padding:14px 24px;
                                  color:white;
                                  border-radius:8px;
                                  text-decoration:none;">
                            Xác thực tài khoản
                        </a>
                    </p>

                    <p>
                        Nếu bạn không đăng ký EZone,
                        hãy bỏ qua email này.
                    </p>
                </div>
                """;

            var text =
                $"Xin chào {displayName}!\n\n" +
                "Vui lòng xác thực tài khoản EZone:\n" +
                verificationLink;

            await SendEmailAsync(
                toEmail,
                displayName,
                "[EZone] Xác thực tài khoản",
                html,
                text
            );
        }
    }
}
