using Google.Cloud.Firestore;

namespace WebChatEIU.Models.Firestore;

internal static class AnonymousAnimals
{
    private static readonly HashSet<string> Known =
    ["Anonymous Fox", "Anonymous Panda", "Anonymous Cat", "Anonymous Bear", "Anonymous Owl", "Anonymous Koala",
     "Anonymous Bunny", "Anonymous Hamster", "Anonymous Penguin", "Anonymous Shiba", "Anonymous Raccoon",
     "Anonymous Red Panda", "Anonymous Capybara"];

    internal static bool IsKnown(string? value) => value != null && Known.Contains(value);

    internal static string ForRole(string? value, bool userOne) =>
        IsKnown(value) ? value! : userOne ? "Anonymous Fox" : "Anonymous Panda";

    internal static string? Selected(DocumentSnapshot profile) =>
        profile.TryGetValue<string>("SelectedAnonymousAnimal", out var value) && IsKnown(value) ? value : null;
}
