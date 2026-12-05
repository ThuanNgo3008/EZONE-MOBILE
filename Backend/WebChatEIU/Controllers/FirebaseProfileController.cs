using FirebaseAdmin.Auth;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Models.Firestore;
using WebChatEIU.Services;
namespace WebChatEIU.Controllers;
public sealed record ProfileChange(string Fullname,string MajorCode,string Cohort,int BirthYear,string[] Interests,string? AnonymousAnimal,string? ProfilePhoto = null);
[ApiController, Authorize(Policy=FirebaseAccessPolicy.User), Route("api/firebase-profile")]
public sealed class FirebaseProfileController(FirestoreDb db,FirebaseAuth auth,PrivateMediaFiles media):ControllerBase {
 private string Uid=>((FirebaseBearerSession.Session)HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]!).Uid;
 private static object View(DocumentSnapshot d){var u=d.ConvertTo<FirebaseUser>();return new{fullname=u.Fullname,email=u.Email,majorCode=u.MajorCode,cohort=u.Cohort,birthYear=u.BirthYear,interests=u.Interests,anonymousAnimal=AnonymousAnimals.ForRole(AnonymousAnimals.Selected(d),true),profilePhoto=PrivateMediaFiles.StoredProfilePhoto(d.ContainsField("ProfilePhoto")?d.GetValue<string>("ProfilePhoto"):null)};}
 private async Task<bool> Eligible(CancellationToken ct){var account=await auth.GetUserAsync(Uid,ct);return FirebaseMatchEligibilityService.HasEligibleAuthAccount(account);}
 [HttpGet]public async Task<IActionResult> Read(CancellationToken ct){Response.Headers.CacheControl="no-store";if(!await Eligible(ct))return Forbid();var d=await FirebaseAccessPolicy.ReadCallerProfileAsync(HttpContext,db,Uid,ct);if(!d.Exists)return NotFound();if(!FirebaseMatchEligibilityService.HasEligibleProfile(d.ConvertTo<FirebaseUser>()))return Forbid();return Ok(View(d));}
 [HttpPatch, RequestSizeLimit(400_000)]public async Task<IActionResult> Save(ProfileChange p,CancellationToken ct){
  if(string.IsNullOrWhiteSpace(p.Fullname)||p.Fullname.Length>100||string.IsNullOrWhiteSpace(p.MajorCode)||p.MajorCode.Length>20||string.IsNullOrWhiteSpace(p.Cohort)||p.Cohort.Length>20||p.BirthYear<1900||p.BirthYear>DateTime.UtcNow.Year||p.Interests is null||p.Interests.Length is <3 or >10||p.Interests.Any(x=>string.IsNullOrWhiteSpace(x)||x.Length>60)||p.Interests.Select(x=>x.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Count()!=p.Interests.Length||p.AnonymousAnimal is not null&&!AnonymousAnimals.IsKnown(p.AnonymousAnimal))return BadRequest(new{code="invalid_profile"});
  Response.Headers.CacheControl="no-store";if(!await Eligible(ct))return Forbid();var reference=db.Collection("users").Document(Uid);
  string? normalizedPhoto=null;
  if(p.ProfilePhoto is { Length: > 0 } suppliedPhoto){
   var profile=await reference.GetSnapshotAsync(ct);
   if(!profile.Exists||!FirebaseMatchEligibilityService.HasEligibleProfile(profile.ConvertTo<FirebaseUser>()))return Forbid();
   try { normalizedPhoto=await media.NormalizeProfilePhoto(suppliedPhoto,ct); }
   catch(Exception error) when(error is ArgumentException or FormatException) { return BadRequest(new{code="invalid_profile_photo"}); }
   catch(Exception error) when(error is InvalidOperationException or IOException || error is OperationCanceledException && !ct.IsCancellationRequested) { return StatusCode(503,new{code="profile_photo_unavailable"}); }
  }
  var saved=await db.RunTransactionAsync(async tx=>{var d=await tx.GetSnapshotAsync(reference);if(!d.Exists||!FirebaseMatchEligibilityService.HasEligibleProfile(d.ConvertTo<FirebaseUser>()))return false;var values=new Dictionary<string,object>{["Fullname"]=p.Fullname.Trim(),["MajorCode"]=p.MajorCode.Trim(),["Cohort"]=p.Cohort.Trim(),["BirthYear"]=p.BirthYear,["Interests"]=p.Interests.Select(x=>x.Trim()).ToArray()};if(p.AnonymousAnimal is not null)values["SelectedAnonymousAnimal"]=p.AnonymousAnimal;if(p.ProfilePhoto is not null)values["ProfilePhoto"]=normalizedPhoto is null?FieldValue.Delete:normalizedPhoto;tx.Update(reference,values);return true;},cancellationToken:ct);
  return saved?Ok(View(await reference.GetSnapshotAsync(ct))):Forbid();
 }
}
