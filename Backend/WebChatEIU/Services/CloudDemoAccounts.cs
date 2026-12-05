namespace WebChatEIU.Services;

/// <summary>Limits the laptop's real Firebase demo to the approved test inboxes.</summary>
public sealed class CloudDemoAccounts(IConfiguration configuration)
{
    public bool Enabled => configuration.GetValue<bool>("CloudDemo:Enabled");
    public bool RestrictsToDemoAccounts => Enabled && !configuration.GetValue<bool>("CloudDemo:AllowVerifiedEiu");
    public string[] Emails { get; } = configuration.GetSection("CloudDemo:AllowedEmails")
        .GetChildren().Select(entry => entry.Value?.Trim())
        .OfType<string>().Where(email => email.EndsWith("@eiu.edu.vn", StringComparison.OrdinalIgnoreCase))
        .Distinct(StringComparer.OrdinalIgnoreCase).Take(2).ToArray();

    internal static bool IsEiuEmail(string? email) => email is not null &&
        email.IndexOf('@') > 0 && email.EndsWith("@eiu.edu.vn", StringComparison.OrdinalIgnoreCase) &&
        email.IndexOf('@') == email.LastIndexOf('@');

    public bool Allows(string? email) => !Enabled || IsEiuEmail(email) &&
        (!RestrictsToDemoAccounts || Emails.Contains(email, StringComparer.OrdinalIgnoreCase));
}
