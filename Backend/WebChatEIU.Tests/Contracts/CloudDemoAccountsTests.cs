using Microsoft.Extensions.Configuration;
using WebChatEIU.Services;

namespace WebChatEIU.Tests.Contracts;

public class CloudDemoAccountsTests
{
    [Fact]
    public void DefaultHostKeepsExistingAccountPolicy()
    {
        var policy = Make();
        Assert.False(policy.Enabled);
        Assert.True(policy.Allows(null));
    }

    [Fact]
    public void LocalCloudDemoFailsClosedUntilTesterInboxesAreConfigured()
    {
        var policy = Make(new Dictionary<string, string?> { ["CloudDemo:Enabled"] = "true" });
        Assert.True(policy.Enabled);
        Assert.False(policy.Allows("not-approved@eiu.edu.vn"));
        Assert.False(policy.Allows(null));
    }

    [Fact]
    public void DemoTrimsAndDeduplicatesEiuInboxesAndRestrictsThePair()
    {
        var policy = Make(new Dictionary<string, string?>
        {
            ["CloudDemo:Enabled"] = "true",
            ["CloudDemo:AllowedEmails:0"] = " First@eiu.edu.vn ",
            ["CloudDemo:AllowedEmails:1"] = "outsider@example.invalid",
            ["CloudDemo:AllowedEmails:2"] = "first@eiu.edu.vn",
            ["CloudDemo:AllowedEmails:3"] = "second@eiu.edu.vn",
            ["CloudDemo:AllowedEmails:4"] = "third@eiu.edu.vn",
        });
        Assert.True(policy.Allows("FIRST@eiu.edu.vn"));
        Assert.True(policy.Allows("second@eiu.edu.vn"));
        Assert.False(policy.Allows("third@eiu.edu.vn"));
        Assert.False(policy.Allows("outsider@example.invalid"));
    }

    [Fact]
    public void ExplicitMultiUserModeKeepsTheEiuDomainBoundaryWithoutThePairLimit()
    {
        var policy = Make(new Dictionary<string, string?>
        {
            ["CloudDemo:Enabled"] = "true",
            ["CloudDemo:AllowVerifiedEiu"] = "true",
        });

        Assert.True(policy.Enabled);
        Assert.False(policy.RestrictsToDemoAccounts);
        Assert.True(policy.Allows("third@EIU.EDU.VN"));
        Assert.False(policy.Allows("third@sub.eiu.edu.vn"));
        Assert.False(policy.Allows("third@other.example@eiu.edu.vn"));
        Assert.False(policy.Allows(null));
    }

    private static CloudDemoAccounts Make(Dictionary<string, string?>? settings = null) =>
        new(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
}
