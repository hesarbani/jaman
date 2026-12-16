namespace Jaman.Domain;

public sealed class PropertyDraft
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Title { get; private set; }

    public PropertyDraft(string title)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(title);
        if (title.Trim().Length > 150) throw new ArgumentOutOfRangeException(nameof(title));
        Title = title.Trim();
    }
}
