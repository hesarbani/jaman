namespace Jaman.Domain;

public sealed class BlogCategory
{
    public Guid Id {get;set;}
    public Guid? ParentId {get;set;}
    public int Revision {get;set;}
    public required string Name {get;set;}
    public required string Slug {get;set;}
    public string Description {get;set;}="";
}

public sealed class BlogEntry
{
    public Guid Id {get;set;}
    public required string Kind {get;set;}
    public required string Slug {get;set;}
    public int Revision {get;set;}
}

public sealed class BlogRevision
{
    public Guid EntryId {get;set;}
    public int Revision {get;set;}
    public Guid? CategoryId {get;set;}
    public required string ActorId {get;set;}
    public required string Reason {get;set;}
    public required string Action {get;set;}
    public DateTime AtUtc {get;set;}
    public DateTime? PublishUtc {get;set;}
    public required string Title {get;set;}
    public required string Excerpt {get;set;}
    public required string Author {get;set;}
    public required string Tags {get;set;}
    public required string Content {get;set;}
    public byte[]? Cover {get;set;}
    public bool NoIndex {get;set;}
}
