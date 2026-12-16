using System.Text.Json.Serialization;

namespace Jaman.Application.Stays;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record BankChange(string Action, Guid? Id, int Revision, Guid? CurrentDefault, string? Iban, string? Suffix, bool Confirm);
public record VerifiedBank(string Token, string Name, string Suffix);
public interface IBankVerifier
{
    bool Demo { get; }
    bool Available { get; }
    Task<VerifiedBank> Verify(string owner, string iban, CancellationToken ct);
}
public interface IOwnerBankStore
{
    Task<bool> BankEligible(string owner, bool demo, CancellationToken ct);
    Task<object> OwnerBanks(Actor a, bool demo, bool available, DateTime now, CancellationToken ct);
    Task ChangeBank(Actor a, BankChange command, VerifiedBank? verified, bool demo, DateTime now, CancellationToken ct);
}

public class OwnerBankHandler(IOwnerBankStore store, IBankVerifier verifier, TimeProvider time)
{
    static void Check(Actor a)
    {
        if (a.Role != "host") throw new RequestError("دسترسی ندارید", 403);
    }
    static string Normalize(string? raw)
    {
        if (raw is not {Length: > 0 and <= 60}) throw new RequestError("شبا را وارد کنید.");
        var iban = string.Concat(raw.ToUpperInvariant().Where(c => c != ' ' && c != '-').Select(c => c switch
        {
            >= '۰' and <= '۹' => (char)('0'+c-'۰'),
            >= '٠' and <= '٩' => (char)('0'+c-'٠'),
            _ => c
        }));
        if (iban.Length == 24) iban = "IR" + iban;
        if (iban.Length != 26 || !iban.StartsWith("IR") || !iban[2..].All(char.IsAsciiDigit))
            throw new RequestError("شبا باید شامل IR و ۲۴ رقم باشد.");
        int remainder = 0;
        foreach (var digit in iban[4..] + "1827" + iban[2..4])
            remainder = (remainder * 10 + digit - '0') % 97;
        if (remainder != 1 || iban[2..4] is "00" or "01" or "99") throw new RequestError("رقم کنترل شبا معتبر نیست.");
        return iban;
    }
    public Task<object> Read(Actor a, CancellationToken ct)
    {
        Check(a);
        return store.OwnerBanks(a, verifier.Demo, verifier.Available, time.GetUtcNow().UtcDateTime, ct);
    }
    public async Task Change(Actor a, BankChange input, CancellationToken ct)
    {
        Check(a);
        if (!input.Confirm || input.Action is not ("add" or "default" or "archive") || input.Revision < 0 ||
            input.Suffix is not {Length: 4} || !input.Suffix.All(char.IsAsciiDigit))
            throw new RequestError("عملیات و چهار رقم پایانی را تأیید کنید.");
        VerifiedBank? verified = null;
        if (input.Action == "add")
        {
            if (input.Id != null || input.Revision != 0) throw new RequestError("درخواست ثبت نامعتبر است.");
            var iban = Normalize(input.Iban);
            if (!iban.EndsWith(input.Suffix, StringComparison.Ordinal)) throw new RequestError("چهار رقم پایانی با شبا مطابقت ندارد.");
            if (!await store.BankEligible(a.Id, verifier.Demo, ct)) throw new RequestError("ابتدا احراز هویت مالک را تکمیل کنید.",403);
            if (!verifier.Available) throw new RequestError("سرویس تطبیق مالکیت حساب در دسترس نیست.",503);
            verified = await verifier.Verify(a.Id, iban, ct);
        }
        else if (input.Id == null || input.Iban != null) throw new RequestError("حساب مورد نظر را انتخاب کنید.");
        await store.ChangeBank(a, input with { Iban = null }, verified, verifier.Demo, time.GetUtcNow().UtcDateTime, ct);
    }
}
