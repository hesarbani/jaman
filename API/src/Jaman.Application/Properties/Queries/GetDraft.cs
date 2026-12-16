namespace Jaman.Application.Properties.Queries;

public sealed record GetDraft(Guid Id);
public sealed record DraftDetails(Guid Id, string Title);

public interface IDraftReader
{
    Task<DraftDetails?> FindAsync(Guid id, CancellationToken token);
}

public sealed class GetDraftHandler(IDraftReader reader)
{
    public Task<DraftDetails?> Handle(GetDraft query, CancellationToken token)
        => reader.FindAsync(query.Id, token);
}
