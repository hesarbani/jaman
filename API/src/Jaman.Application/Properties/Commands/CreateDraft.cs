using Jaman.Domain;

namespace Jaman.Application.Properties.Commands;

public sealed record CreateDraft(string Title);

public interface IDraftWriter
{
    Task AddAsync(PropertyDraft draft, CancellationToken token);
}

public sealed class CreateDraftHandler(IDraftWriter writer)
{
    public async Task<Guid> Handle(CreateDraft command, CancellationToken token)
    {
        var draft = new PropertyDraft(command.Title);
        await writer.AddAsync(draft, token);
        return draft.Id;
    }
}
