using System.Text.Json;
using System.Text.Json.Serialization;

namespace WebChatEIU.Services;

// Single-host demo state. The separate lock survives atomic replacement of the
// checkpoint and prevents concurrent demo hosts or maintenance commands.
internal sealed class FirestoreDemoBudgetFile : IDisposable
{
    private readonly string path;
    private readonly FileStream lease;

    internal sealed record Checkpoint(
        [property: JsonRequired] DateTimeOffset WindowStarted,
        [property: JsonRequired] long WindowReads,
        [property: JsonRequired] DateTimeOffset MinuteStarted,
        [property: JsonRequired] int MinuteReads,
        [property: JsonRequired] DateTimeOffset ResumeAt,
        [property: JsonRequired] bool PendingRpc);

    internal static FirestoreDemoBudgetFile Open(string project)
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData,
            Environment.SpecialFolderOption.Create);
        if (!Path.IsPathFullyQualified(root))
            throw new IOException("The Firestore demo requires a stable local application-data directory.");
        return new(Path.Combine(root, "EZone", "FirestoreSafety", project));
    }

    internal FirestoreDemoBudgetFile(string directory)
    {
        Directory.CreateDirectory(directory);
        path = Path.Combine(directory, "budget.json");
        lease = new FileStream(Path.Combine(directory, "budget.lock"), FileMode.OpenOrCreate,
            FileAccess.ReadWrite, FileShare.None);
    }

    internal Checkpoint? Load()
    {
        try
        {
            using var stream = File.OpenRead(path);
            var state = JsonSerializer.Deserialize<Checkpoint>(stream);
            if (state is null || state.WindowReads < 0 || state.MinuteReads < 0 ||
                state.WindowStarted == default || state.MinuteStarted == default ||
                state.WindowStarted >= DateTimeOffset.MaxValue.AddDays(-1) ||
                state.MinuteStarted >= DateTimeOffset.MaxValue.AddMinutes(-1))
                throw new InvalidDataException("Invalid Firestore demo read budget checkpoint.");
            return state;
        }
        catch (FileNotFoundException) { return null; }
    }

    internal void Save(Checkpoint state)
    {
        var pending = path + ".next";
        using (var stream = new FileStream(pending, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(stream, state);
            stream.Flush(flushToDisk: true);
        }
        File.Move(pending, path, overwrite: true);
    }

    public void Dispose() => lease.Dispose();
}
