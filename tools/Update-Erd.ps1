param(
    [string]$Connection = 'Server=(localdb)\MSSQLLocalDB;Database=Jaman;Integrated Security=True;TrustServerCertificate=True'
)
$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot '../Documentation/ERD.html'
$cn = [System.Data.SqlClient.SqlConnection]::new($Connection)
try {
    $cn.Open()
    $cmd = $cn.CreateCommand()
    $cmd.CommandText = @'
select t.name,
(select c.name, type_name(c.user_type_id) as type, c.max_length as bytes,c.is_nullable as nullable from sys.columns c where c.object_id=t.object_id order by column_id for json path) as cols,
(select i.name,i.is_unique as uq,i.is_primary_key as pk,i.filter_definition as filter,(select col_name(ic.object_id,ic.column_id) as col from sys.index_columns ic where ic.object_id=i.object_id and ic.index_id=i.index_id order by ic.key_ordinal for json path) as cols from sys.indexes i where i.object_id=t.object_id for json path) as idx,
(select f.name,object_name(f.referenced_object_id) as dest,f.delete_referential_action_desc as onDelete,(select col_name(fc.parent_object_id,fc.parent_column_id) as col,col_name(fc.referenced_object_id,fc.referenced_column_id) as target from sys.foreign_key_columns fc where fc.constraint_object_id=f.object_id order by constraint_column_id for json path) as cols from sys.foreign_keys f where f.parent_object_id=t.object_id for json path) as fk,
(select cc.definition as [rule] from sys.check_constraints cc where cc.parent_object_id=t.object_id for json path) as checks
from sys.tables t where t.name <> '__EFMigrationsHistory' order by t.name for json path
'@
    $reader = $cmd.ExecuteReader()
    $schema = [System.Text.StringBuilder]::new()
    while($reader.Read()){ [void]$schema.Append($reader.GetString(0)) }
    $json = $schema.ToString().Replace('<','\u003c')
    $names = (ConvertFrom-Json $json).name
    if ('Bookings' -notin $names -or 'Users' -notin $names) { throw 'Expected a migrated Jaman database' }
    $html = [IO.File]::ReadAllText($target)
    $start = $html.IndexOf('const data=') + 'const data='.Length
    $end = $html.IndexOf(', by=id=>document.getElementById')
    if ($start -lt 12 -or $end -lt $start) { throw 'Missing ERD template' }
    [IO.File]::WriteAllText($target, $html.Substring(0,$start) + $json + $html.Substring($end))
} finally { $cn.Dispose() }
