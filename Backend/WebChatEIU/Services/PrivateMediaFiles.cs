using System.Diagnostics;
using System.Text.Json;
namespace WebChatEIU.Services;

public sealed class PrivateMediaFiles(IConfiguration config) {
    private static readonly SemaphoreSlim ProcessBudget = new(2);
    internal const string ProfilePhotoPrefix = "data:image/jpeg;base64,";
    private const string PngPhotoPrefix = "data:image/png;base64,";
    private const int ProfilePhotoLimit = 128 * 1024;
    internal static string? StoredProfilePhoto(string? value) =>
        value is not null && value.Length > ProfilePhotoPrefix.Length &&
        value.Length <= ProfilePhotoPrefix.Length + ((ProfilePhotoLimit + 2) / 3) * 4 &&
        value.StartsWith(ProfilePhotoPrefix, StringComparison.Ordinal) ? value : null;
    internal async Task<string> NormalizeProfilePhoto(string value, CancellationToken ct) {
        var isPng = value.StartsWith(PngPhotoPrefix, StringComparison.Ordinal);
        if ((!isPng && !value.StartsWith(ProfilePhotoPrefix, StringComparison.Ordinal)) || value.Length > 350_000)
            throw new ArgumentException("invalid_profile_photo");
        var data = Convert.FromBase64String(value[(isPng ? PngPhotoPrefix.Length : ProfilePhotoPrefix.Length)..]);
        var id = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        var input = FilePath(id, ".input");
        try {
            await File.WriteAllBytesAsync(input, data, ct);
            var info = await Validate(id, "Image", isPng ? "image/png" : "image/jpeg", ct, profilePhoto: true);
            if (info.Bytes is < 16 or > ProfilePhotoLimit) throw new ArgumentException("invalid_profile_photo");
            return ProfilePhotoPrefix + Convert.ToBase64String(await File.ReadAllBytesAsync(FilePath(id), ct));
        } finally { Delete(id); }
    }
    public string Root {
        get {
            var path=config["Sharing:Root"];
            if(string.IsNullOrEmpty(path)||!Path.IsPathFullyQualified(path))throw new InvalidOperationException("sharing_unavailable");
            var full=Path.GetFullPath(path);if(full==Path.GetPathRoot(full)||full.Split(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar).Any(x=>x.Equals("wwwroot",StringComparison.OrdinalIgnoreCase)))throw new InvalidOperationException("sharing_unavailable");Directory.CreateDirectory(full);return full;
        }
    }
    public string FilePath(string id,string extension=".data") {
        if(id.Length!=64||!id.All(Uri.IsHexDigit)||extension is not (".input" or ".data"))throw new ArgumentException();
        return Path.Combine(Root,id+extension);
    }
    public void Delete(string id){foreach(var ext in new[]{".input",".data"}){var p=FilePath(id,ext);if(File.Exists(p))File.Delete(p);}}
    private async Task<string> Run(string key,IEnumerable<string> args,CancellationToken ct) {
        var executable=config["Sharing:"+key];
        if(string.IsNullOrEmpty(executable)||!Path.IsPathFullyQualified(executable)||!File.Exists(executable))throw new InvalidOperationException("sharing_unavailable");
        using var process=new Process{StartInfo=new ProcessStartInfo(executable){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true}};
        foreach(var arg in args)process.StartInfo.ArgumentList.Add(arg);
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ct);timeout.CancelAfter(TimeSpan.FromSeconds(60));
        await ProcessBudget.WaitAsync(timeout.Token);
        try {process.Start();var output=process.StandardOutput.ReadToEndAsync(timeout.Token);var error=process.StandardError.ReadToEndAsync(timeout.Token);
        try{await process.WaitForExitAsync(timeout.Token);var result=await output;await error;if(process.ExitCode!=0)throw new ArgumentException("invalid_media");return result;}
        catch{if(!process.HasExited)process.Kill(true);throw;}
        }finally{ProcessBudget.Release();}
    }
    public async Task<MediaInfo> Validate(string id,string kind,string mime,CancellationToken ct,bool profilePhoto=false) {
        var input=FilePath(id,".input");var output=FilePath(id);
        var bytes=new FileInfo(input).Length;
        if(bytes<16||bytes>(kind=="Image"?8L:24L)*1024*1024)throw new ArgumentException("invalid_media_size");
        var magic=new byte[12];await using(var file=File.OpenRead(input)){await file.ReadExactlyAsync(magic,ct);}
        var png=magic[0]==137&&magic[1]==80&&magic[2]==78&&magic[3]==71;
        var jpeg=magic[0]==255&&magic[1]==216&&magic[2]==255;
        var mp4=System.Text.Encoding.ASCII.GetString(magic,4,4)=="ftyp";
        if(kind=="Image"&&!(mime=="image/png"&&png||mime=="image/jpeg"&&jpeg)||kind=="Video"&&!(mime=="video/mp4"&&mp4))throw new ArgumentException("invalid_media_type");
        using var probe=JsonDocument.Parse(await Run("FFprobe",new[]{"-v","error","-protocol_whitelist","file,pipe","-show_streams","-show_format","-of","json",input},ct));
        var streams=probe.RootElement.GetProperty("streams").EnumerateArray().ToArray();var videos=streams.Where(x=>x.GetProperty("codec_type").GetString()=="video").ToArray();
        if(videos.Length!=1||streams.Any(x=>x.GetProperty("codec_type").GetString() is not ("video" or "audio")))throw new ArgumentException("invalid_media_streams");
        var video=videos[0];var width=video.GetProperty("width").GetInt32();var height=video.GetProperty("height").GetInt32();
        if(width<1||height<1||width>4096||height>4096||(long)width*height>16_000_000)throw new ArgumentException("invalid_media_dimensions");
        double duration=0;
        var args=new List<string>{"-y","-v","error","-xerror","-threads","1","-protocol_whitelist","file,pipe","-i",input,"-map","0:v:0","-map_metadata","-1","-map_chapters","-1"};
        if(kind=="Video") {
            if(video.GetProperty("codec_name").GetString()!="h264"||streams.Any(x=>x.GetProperty("codec_type").GetString()=="audio"&&x.GetProperty("codec_name").GetString()!="aac"))throw new ArgumentException("unsupported_video_codec");
            if(!double.TryParse(probe.RootElement.GetProperty("format").GetProperty("duration").GetString(),System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out duration)||!double.IsFinite(duration)||duration<=0||duration>30||width>1920||height>1920||(long)width*height>1920*1080)throw new ArgumentException("invalid_video_duration");
            // Decode the bounded complete clip to reject corrupt/non-decodable data; do not transcode it.
            await Run("FFmpeg",new[]{"-v","error","-xerror","-threads","1","-protocol_whitelist","file,pipe","-i",input,"-map","0:v:0","-map","0:a?","-f","null","-"},ct);
            args.AddRange(new[]{"-map","0:a?","-c","copy","-f","mp4","-movflags","+faststart",output});
        } else {
            if(video.GetProperty("codec_name").GetString() is not ("png" or "mjpeg"))throw new ArgumentException("unsupported_image_codec");
            args.AddRange(profilePhoto
                ? new[]{"-vf","scale=320:320:force_original_aspect_ratio=decrease","-frames:v","1","-c:v","mjpeg","-q:v","5","-f","image2",output}
                : new[]{"-frames:v","1","-c:v","png","-f","image2",output});
        }
        await Run("FFmpeg",args,ct);
        var resultBytes=new FileInfo(output).Length;if(resultBytes>24L*1024*1024)throw new ArgumentException("invalid_media_size");
        return new(profilePhoto ? "image/jpeg" : kind=="Image"?"image/png":"video/mp4",resultBytes,width,height,duration);
    }
}
public sealed record MediaInfo(string Mime,long Bytes,int Width,int Height,double Duration);
