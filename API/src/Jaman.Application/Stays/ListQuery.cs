namespace Jaman.Application.Stays;

public static class ListQuery
{
    public static string Term(string? value)
    {
        if(value?.Length>100)throw new RequestError("جست‌وجو حداکثر ۱۰۰ نویسه است.");
        return new string((value??"").Trim().Select(c=>c switch {
            >= '۰' and <= '۹'=>(char)('0'+c-'۰'),
            >= '٠' and <= '٩'=>(char)('0'+c-'٠'),
            'ي'=>'ی','ك'=>'ک',_=>c
        }).ToArray());
    }
}
