using Microsoft.AspNetCore.SignalR;
using WebChatEIU.Services;

namespace WebChatEIU.Hubs;

internal sealed class FirestoreHubFilter : IHubFilter
{
    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        using var operation = FirestoreReadGuard.Enter("SignalR OnConnected");
        await next(context);
    }

    public async ValueTask<object?> InvokeMethodAsync(
        HubInvocationContext context, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        using var operation = FirestoreReadGuard.Enter($"SignalR {context.HubMethod.Name}");
        try { return await next(context); }
        catch (FirestoreQuotaException) { throw new HubException(FirestoreQuotaException.ErrorCode); }
    }
}
