using System.Net.Http.Headers;
using Microsoft.Extensions.DependencyInjection;
using WebChatEIU.Services;
namespace WebChatEIU.IntegrationTests.HttpSecurity;
internal sealed partial class HttpSecurityHost {
 internal async Task<HttpResponseMessage> SendMediaAsync(string path,string? token,byte[] bytes){
  settings.AssertEnvironmentUnchanged();using var request=new HttpRequestMessage(HttpMethod.Put,path){Content=new ByteArrayContent(bytes)};request.Content.Headers.ContentType=new MediaTypeHeaderValue("application/octet-stream");if(token is not null)request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);return await client!.SendAsync(request);
 }
 internal async Task CleanupSharingAsync(){using var scope=app!.Services.CreateScope();await scope.ServiceProvider.GetRequiredService<FirebaseSharingService>().Cleanup(default);}
}
