using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class EmailServiceTests
{
    [Theory]
    [InlineData(null, "abcd efgh ijkl mnop")]
    [InlineData("   ", "abcd efgh ijkl mnop")]
    [InlineData("YOUR_GMAIL_ADDRESS", "abcd efgh ijkl mnop")]
    [InlineData("not-an-email", "abcd efgh ijkl mnop")]
    [InlineData("sender@gmail.com", null)]
    [InlineData("sender@gmail.com", "   ")]
    [InlineData("sender@gmail.com", "YOUR_GMAIL_APP_PASSWORD")]
    public void Constructor_RejectsMissingInvalidOrPlaceholderCredentials(string? email, string? appPassword)
    {
        var config = BuildConfig(new Dictionary<string, string?>
        {
            ["Gmail:Email"] = email,
            ["Gmail:AppPassword"] = appPassword,
        });

        Assert.Throws<InvalidOperationException>(() => new EmailService(config));
    }

    [Fact]
    public void NormalizeAppPassword_StripsSpacesNewlinesNbspAndZeroWidthChars()
    {
        var raw = " \tabcd\u00A0efgh\r\nijkl\u200B mnop\uFEFF ";
        Assert.Equal("abcdefghijklmnop", EmailService.NormalizeAppPassword(raw));
    }

    [Theory]
    [InlineData(null, "localhost")]
    [InlineData("", "localhost")]
    [InlineData("Laptop Thuận", "localhost")]
    [InlineData("Thuan's-PC", "localhost")]
    [InlineData("bad domain", "localhost")]
    [InlineData("ezone.eiu.edu.vn", "ezone.eiu.edu.vn")]
    public void ResolveLocalDomain_EnsuresValidAsciiRfc5321Domain(string? configured, string expected)
    {
        Assert.Equal(expected, EmailService.ResolveLocalDomain(configured));
    }

    [Fact]
    public void ResolveEndpoints_DefaultsToStartTls587WithSslOnConnect465Fallback()
    {
        var endpoints = EmailService.ResolveEndpoints(BuildConfig(new Dictionary<string, string?>()));
        Assert.Equal(2, endpoints.Count);
        Assert.Equal(new EmailService.SmtpEndpoint("smtp.gmail.com", 587, SecureSocketOptions.StartTls), endpoints[0]);
        Assert.Equal(new EmailService.SmtpEndpoint("smtp.gmail.com", 465, SecureSocketOptions.SslOnConnect), endpoints[1]);
    }

    [Fact]
    public void ResolveEndpoints_RespectsExplicitPortAndInferredSecurity()
    {
        var ssl = EmailService.ResolveEndpoints(BuildConfig(new Dictionary<string, string?>
        {
            ["Gmail:Port"] = "465",
        }));
        var singleSsl = Assert.Single(ssl);
        Assert.Equal(new EmailService.SmtpEndpoint("smtp.gmail.com", 465, SecureSocketOptions.SslOnConnect), singleSsl);

        var startTls = EmailService.ResolveEndpoints(BuildConfig(new Dictionary<string, string?>
        {
            ["Gmail:Port"] = "587",
        }));
        var singleStartTls = Assert.Single(startTls);
        Assert.Equal(new EmailService.SmtpEndpoint("smtp.gmail.com", 587, SecureSocketOptions.StartTls), singleStartTls);
    }

    [Fact]
    public async Task SendVerificationLinkAsync_SendsValidEhloNormalizedCredentialsAndVerificationEmail()
    {
        await using var smtp = new LoopbackSmtpServer(LoopbackSmtpMode.AcceptDelivery);
        var config = BuildConfig(new Dictionary<string, string?>
        {
            ["Gmail:Email"] = "  ezone.sender@gmail.com \r\n",
            ["Gmail:AppPassword"] = "abcd\u00A0efgh\tijkl\nmnop",
            ["Gmail:LocalDomain"] = "Laptop Thuận",
        });

        var service = new EmailService(
            config,
            logger: null,
            clientFactory: null,
            endpointsOverride: new[]
            {
                new EmailService.SmtpEndpoint("127.0.0.1", smtp.Port, SecureSocketOptions.None),
            });

        const string link = "https://ezone-afa80.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=test-code-123";
        await service.SendVerificationLinkAsync(" student@eiu.edu.vn ", "Nguyễn Văn Thuận", link);

        Assert.Equal(1, smtp.ConnectionCount);
        Assert.Contains("EHLO localhost", smtp.Commands);
        Assert.Equal("ezone.sender@gmail.com", smtp.AuthUsername);
        Assert.Equal("abcdefghijklmnop", smtp.AuthPassword);
        Assert.Contains(smtp.Commands, cmd => cmd.StartsWith("MAIL FROM:<ezone.sender@gmail.com>", StringComparison.Ordinal));
        Assert.Contains("RCPT TO:<student@eiu.edu.vn>", smtp.Commands);

        using var rawStream = new MemoryStream(Encoding.UTF8.GetBytes(smtp.ReceivedData));
        var parsed = await MimeKit.MimeMessage.LoadAsync(rawStream);
        Assert.Equal("[EZone] Xác thực tài khoản", parsed.Subject);
        Assert.EndsWith("@gmail.com", parsed.MessageId, StringComparison.OrdinalIgnoreCase);
        Assert.Contains(link, parsed.TextBody);
        Assert.Contains(WebUtility.HtmlEncode(link), parsed.HtmlBody);
        Assert.Contains("Nguyễn Văn Thuận", parsed.TextBody);
    }

    [Fact]
    public async Task SendVerificationLinkAsync_DoesNotRetryFallbackWhenFailureOccursDuringSend()
    {
        await using var primary = new LoopbackSmtpServer(LoopbackSmtpMode.FailOnData);
        await using var fallback = new LoopbackSmtpServer(LoopbackSmtpMode.AcceptDelivery);

        var service = new EmailService(
            ValidConfig(),
            logger: null,
            clientFactory: null,
            endpointsOverride: new[]
            {
                new EmailService.SmtpEndpoint("127.0.0.1", primary.Port, SecureSocketOptions.None),
                new EmailService.SmtpEndpoint("127.0.0.1", fallback.Port, SecureSocketOptions.None),
            });

        await Assert.ThrowsAsync<SmtpProtocolException>(() =>
            service.SendVerificationLinkAsync(
                "student@eiu.edu.vn",
                "Student",
                "https://ezone-afa80.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=no-dup"));

        Assert.Equal(1, primary.ConnectionCount);
        Assert.Equal(0, fallback.ConnectionCount);
    }

    [Fact]
    public async Task SendVerificationLinkAsync_SurfacesAuthenticationExceptionWhenServerClosesAfter535()
    {
        // Mirrors live smtp.gmail.com behavior: replies 535 5.7.8 to AUTH PLAIN and
        // immediately closes the socket. Single-mechanism auth must throw
        // AuthenticationException (not SmtpProtocolException) and must not retry fallback.
        await using var primary = new LoopbackSmtpServer(LoopbackSmtpMode.RejectAuthAndClose);
        await using var fallback = new LoopbackSmtpServer(LoopbackSmtpMode.AcceptDelivery);

        var service = new EmailService(
            ValidConfig(),
            logger: null,
            clientFactory: null,
            endpointsOverride: new[]
            {
                new EmailService.SmtpEndpoint("127.0.0.1", primary.Port, SecureSocketOptions.None),
                new EmailService.SmtpEndpoint("127.0.0.1", fallback.Port, SecureSocketOptions.None),
            });

        var ex = await Assert.ThrowsAsync<AuthenticationException>(() =>
            service.SendVerificationLinkAsync(
                "student@eiu.edu.vn",
                "Student",
                "https://ezone-afa80.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=abc"));

        Assert.Contains("5.7.8", ex.Message);
        Assert.Equal(1, primary.ConnectionCount);
        Assert.DoesNotContain(primary.Commands, cmd => cmd.StartsWith("AUTH LOGIN", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(0, fallback.ConnectionCount);
    }

    [Fact]
    public async Task SendVerificationLinkAsync_FallsBackToSecondaryEndpointWhenPrimaryDropsWithProtocolException()
    {
        await using var primary = new LoopbackSmtpServer(LoopbackSmtpMode.DropImmediately);
        await using var fallback = new LoopbackSmtpServer(LoopbackSmtpMode.AcceptDelivery);

        var service = new EmailService(
            ValidConfig(),
            logger: null,
            clientFactory: null,
            endpointsOverride: new[]
            {
                new EmailService.SmtpEndpoint("127.0.0.1", primary.Port, SecureSocketOptions.None),
                new EmailService.SmtpEndpoint("127.0.0.1", fallback.Port, SecureSocketOptions.None),
            });

        await service.SendVerificationLinkAsync(
            "student@eiu.edu.vn",
            "Student",
            "https://ezone-afa80.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=fallback-ok");

        Assert.Equal(1, primary.ConnectionCount);
        Assert.Equal(1, fallback.ConnectionCount);
        Assert.Contains("fallback-ok", fallback.ReceivedData);
    }

    [Fact]
    public async Task SendVerificationLinkAsync_FallsBackWhenPrimaryStripsStartTls()
    {
        await using var primary = new LoopbackSmtpServer(LoopbackSmtpMode.NoStartTls);
        await using var fallback = new LoopbackSmtpServer(LoopbackSmtpMode.AcceptDelivery);

        var service = new EmailService(
            ValidConfig(),
            logger: null,
            clientFactory: null,
            endpointsOverride: new[]
            {
                new EmailService.SmtpEndpoint("127.0.0.1", primary.Port, SecureSocketOptions.StartTls),
                new EmailService.SmtpEndpoint("127.0.0.1", fallback.Port, SecureSocketOptions.None),
            });

        await service.SendVerificationLinkAsync(
            "student@eiu.edu.vn",
            "Student",
            "https://ezone-afa80.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=starttls-fallback");

        Assert.Equal(1, primary.ConnectionCount);
        Assert.Equal(1, fallback.ConnectionCount);
        Assert.Contains("starttls-fallback", fallback.ReceivedData);
    }

    private static IConfiguration ValidConfig() => BuildConfig(new Dictionary<string, string?>
    {
        ["Gmail:Email"] = "ezone.sender@gmail.com",
        ["Gmail:AppPassword"] = "abcd efgh ijkl mnop",
    });

    private static IConfiguration BuildConfig(Dictionary<string, string?> values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values).Build();

    private enum LoopbackSmtpMode
    {
        AcceptDelivery,
        RejectAuthAndClose,
        DropImmediately,
        NoStartTls,
        FailOnData,
    }

    private sealed class LoopbackSmtpServer : IAsyncDisposable
    {
        private readonly TcpListener _listener;
        private readonly CancellationTokenSource _cts = new();
        private readonly Task _acceptLoop;
        private readonly LoopbackSmtpMode _mode;
        private readonly ConcurrentQueue<string> _commands = new();
        private int _connectionCount;

        public int Port { get; }
        public int ConnectionCount => Volatile.Read(ref _connectionCount);
        public IReadOnlyList<string> Commands => _commands.ToArray();
        public string? AuthUsername { get; private set; }
        public string? AuthPassword { get; private set; }
        public string ReceivedData { get; private set; } = string.Empty;

        public LoopbackSmtpServer(LoopbackSmtpMode mode)
        {
            _mode = mode;
            _listener = new TcpListener(IPAddress.Loopback, 0);
            _listener.Start();
            Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            _acceptLoop = Task.Run(AcceptLoopAsync);
        }

        private async Task AcceptLoopAsync()
        {
            while (!_cts.IsCancellationRequested)
            {
                TcpClient client;
                try
                {
                    client = await _listener.AcceptTcpClientAsync(_cts.Token);
                }
                catch
                {
                    break;
                }

                Interlocked.Increment(ref _connectionCount);
                _ = Task.Run(() => HandleClientAsync(client));
            }
        }

        private async Task HandleClientAsync(TcpClient client)
        {
            using (client)
            {
                if (_mode == LoopbackSmtpMode.DropImmediately)
                {
                    return;
                }

                using var stream = client.GetStream();
                using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, leaveOpen: true);
                using var writer = new StreamWriter(stream, Encoding.ASCII, leaveOpen: true)
                {
                    NewLine = "\r\n",
                    AutoFlush = true,
                };

                await writer.WriteLineAsync("220 loopback.smtp ESMTP test");

                while (!_cts.IsCancellationRequested)
                {
                    var line = await reader.ReadLineAsync();
                    if (line is null)
                    {
                        break;
                    }

                    _commands.Enqueue(line);

                    if (line.StartsWith("EHLO ", StringComparison.OrdinalIgnoreCase))
                    {
                        await writer.WriteLineAsync("250-loopback.smtp");
                        if (_mode != LoopbackSmtpMode.NoStartTls)
                        {
                            await writer.WriteLineAsync("250-AUTH LOGIN PLAIN");
                        }
                        await writer.WriteLineAsync("250 8BITMIME");
                    }
                    else if (line.StartsWith("AUTH PLAIN ", StringComparison.OrdinalIgnoreCase))
                    {
                        var token = line["AUTH PLAIN ".Length..].Trim();
                        var decoded = Encoding.UTF8.GetString(Convert.FromBase64String(token)).Split('\0');
                        if (decoded.Length >= 3)
                        {
                            AuthUsername = decoded[1];
                            AuthPassword = decoded[2];
                        }

                        if (_mode == LoopbackSmtpMode.RejectAuthAndClose)
                        {
                            await writer.WriteLineAsync("535-5.7.8 Username and Password not accepted.");
                            await writer.WriteLineAsync("535 5.7.8 BadCredentials");
                            return; // Immediately close TCP socket like live smtp.gmail.com.
                        }

                        await writer.WriteLineAsync("235 2.7.0 Accepted");
                    }
                    else if (line.StartsWith("MAIL FROM:", StringComparison.OrdinalIgnoreCase)
                        || line.StartsWith("RCPT TO:", StringComparison.OrdinalIgnoreCase))
                    {
                        await writer.WriteLineAsync("250 2.1.0 OK");
                    }
                    else if (string.Equals(line, "DATA", StringComparison.OrdinalIgnoreCase))
                    {
                        if (_mode == LoopbackSmtpMode.FailOnData)
                        {
                            return; // Abrupt disconnect during DATA phase.
                        }

                        await writer.WriteLineAsync("354 Go ahead");
                        var data = new StringBuilder();
                        while (true)
                        {
                            var bodyLine = await reader.ReadLineAsync();
                            if (bodyLine is null || bodyLine == ".")
                            {
                                break;
                            }

                            data.AppendLine(bodyLine);
                        }

                        ReceivedData = data.ToString();
                        await writer.WriteLineAsync("250 2.0.0 OK");
                    }
                    else if (string.Equals(line, "QUIT", StringComparison.OrdinalIgnoreCase))
                    {
                        await writer.WriteLineAsync("221 2.0.0 Bye");
                        return;
                    }
                    else
                    {
                        await writer.WriteLineAsync("500 Unknown command");
                    }
                }
            }
        }

        public async ValueTask DisposeAsync()
        {
            _cts.Cancel();
            _listener.Stop();
            try
            {
                await _acceptLoop;
            }
            catch
            {
                // Listener stopped.
            }
            _cts.Dispose();
        }
    }
}
