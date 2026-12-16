using System.IO.Compression;
using System.Xml;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed class FinanceWorkbook : IFinanceWorkbook
{
    const string Sheet="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const string Rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    public string Create(MoneyRow[] rows)=>Build(rows,null,Guid.Empty);
    public string Statement(Guid id,WalletEntry[] entries)=>Build([],entries,id);
    public string CommissionSheet(Allocation[] allocations)=>Build([],null,Guid.Empty,allocations);
    public string BankSheet(ReconciliationFile file)=>Build([],null,Guid.Empty,bank:file);
    public string RefundSheet(RefundRow[] refunds)=>Build([],null,Guid.Empty,refunds:refunds);
    public string PayoutSheet(PayoutRow[] payouts)=>Build([],null,Guid.Empty,null,payouts);
    static string Build(MoneyRow[] rows,WalletEntry[]? entries,Guid walletId,Allocation[]? allocations=null,PayoutRow[]? payouts=null,RefundRow[]? refunds=null,ReconciliationFile? bank=null)
    {
        using var buffer=new MemoryStream();
        using(var zip=new ZipArchive(buffer,ZipArchiveMode.Create,true))
        {
            void Part(string name,string xml)
            {
                using var writer=new StreamWriter(zip.CreateEntry(name).Open());
                writer.Write(xml);
            }
            Part("[Content_Types].xml","""
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                <Default Extension="xml" ContentType="application/xml"/>
                <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                </Types>
                """);
            void Link(string path,string kind,string target)=>Part(path,$"""
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                <Relationship Id="rId1" Type="{Rel}/{kind}" Target="{target}"/></Relationships>
                """);
            Link("_rels/.rels","officeDocument","xl/workbook.xml");
            Link("xl/_rels/workbook.xml.rels","worksheet","worksheets/sheet1.xml");
            Part("xl/workbook.xml",$"""
                <workbook xmlns="{Sheet}" xmlns:r="{Rel}"><sheets><sheet name="مالی جامان" sheetId="1" r:id="rId1"/></sheets></workbook>
                """);
            using var stream=zip.CreateEntry("xl/worksheets/sheet1.xml").Open();
            using var xml=XmlWriter.Create(stream);
            void Start(string tag)=>xml.WriteStartElement(tag,Sheet);
            void End()=>xml.WriteEndElement();
            void Attr(string k,string v)=>xml.WriteAttributeString(k,v);
            void Row(params string?[] values)
            {
                Start("row");
                for(int i=0;i<values.Length;i++)
                {
                    var v=values[i]??"";
                    Start("c");
                    // Only amounts fitting Excel's 15 significant digits are numeric. References are always literal.
                    if((i==6 || (bank!=null && i is 7 or 8) || (allocations!=null && i is 5 or 7)) && v.Length<=15 && long.TryParse(v,out _))xml.WriteElementString("v",Sheet,v);
                    else
                    {
                        Attr("t","inlineStr");Start("is");
                        xml.WriteElementString("t",Sheet,string.Concat(v.Where(XmlConvert.IsXmlChar)));
                        End();
                    }
                    End();
                }
                End();
            }
            Start("worksheet");Start("sheetViews");Start("sheetView");Attr("workbookViewId","0");Attr("rightToLeft","1");End();End();
            Start("cols");Start("col");Attr("min","1");Attr("max","14");Attr("width","24");Attr("customWidth","1");End();End();
            Start("sheetData");
            var zone=TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
            if(bank!=null)
            {
                Row("تاریخ","منبع","درگاه","مرجع","نوع گزارش","نوع جامان","گزارش ریال","جامان ریال","اختلاف خالص ریال","نتیجه","رسیدگی","نسخه","وضعیت گزارش","شناسه گزارش");
                foreach(var l in bank.Lines)Row(bank.Run.Day.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture),
                    bank.Run.Source,bank.Run.Provider,l.Reference,l.ReportKind,l.SystemKind,l.ReportIrr?.ToString(),l.SystemIrr?.ToString(),
                    (DailyMatch.Signed(l.ReportKind,l.ReportIrr)-DailyMatch.Signed(l.SystemKind,l.SystemIrr)).ToString(),
                    l.Issue,l.State,bank.Run.Version.ToString(),bank.Stale?"stale":bank.Run.State,bank.Run.Id.ToString());
            }
            else if(refunds!=null)
            {
                Row("زمان تهران","شناسه درخواست","شناسه پرداخت","رزرو","مسافر","درگاه","مبلغ ریال","وضعیت","مرجع درگاه","وضعیت تراکنش");
                foreach(var r in refunds)Row(TimeZoneInfo.ConvertTimeFromUtc(r.CreatedUtc,zone).ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture),
                    r.Id.ToString(),r.PaymentId.ToString(),r.BookingId.ToString(),r.Payer,r.Provider,r.AmountIrr,r.State,r.Reference??"",r.Gateway??"");
            }
            else if(payouts!=null)
            {
                Row("زمان تهران","شناسه درخواست","مالک","شناسه مالک","کیف پول","چهار رقم آخر","مبلغ ریال","وضعیت","تعداد رزرو","نسخه");
                foreach(var p in payouts)Row(TimeZoneInfo.ConvertTimeFromUtc(p.CreatedUtc,zone).ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture),
                    p.Id.ToString(),p.Name,p.HostId,p.WalletCode,p.LastFour,p.AmountIrr,p.State,p.Items.ToString(),p.Revision.ToString());
            }
            else if(allocations!=null)
            {
                Row("زمان تهران","شناسه رزرو","اقامتگاه","قرارداد","درصد","مبلغ پایه ریال","کمیسیون ریال","سهم مالک ریال","وضعیت رزرو","نسخه","شناسه محاسبه");
                foreach(var a in allocations)Row(TimeZoneInfo.ConvertTimeFromUtc(a.CreatedUtc,zone).ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture),
                    a.BookingId.ToString(),a.Title,a.Contract,(a.RateBps/100m).ToString(System.Globalization.CultureInfo.InvariantCulture),
                    a.GrossIrr,a.FeeIrr,a.NetIrr,a.Status,a.Revision?.ToString(),a.Id.ToString());
            }
            else if(entries!=null)
            {
                Row("زمان تهران","شناسه سند","کیف پول","طرف مقابل","جهت","نوع","مبلغ ریال","تراکنش","تسویه","کمیسیون","سند اصلی");
                foreach(var e in entries)Row(TimeZoneInfo.ConvertTimeFromUtc(e.PostedUtc,zone).ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture),
                    e.Id.ToString(),walletId.ToString(),e.Counterparty,e.Direction=="credit"?"واریز":"برداشت",
                    e.OriginalId!=null?"معکوس":"انتقال",e.AmountIrr,e.TransactionId?.ToString(),e.SettlementId?.ToString(),e.CommissionId?.ToString(),e.OriginalId?.ToString());
            }
            else Row("زمان تهران","شناسه ردیف","شناسه پرداخت","رزرو","نوع","وضعیت","مبلغ ریال","درگاه","مرجع","مسافر","مالک","اقامتگاه","بررسی","مغایرت");
            foreach(var x in rows)Row(TimeZoneInfo.ConvertTimeFromUtc(x.AtUtc,zone).ToString("yyyy-MM-dd HH:mm:ss",System.Globalization.CultureInfo.InvariantCulture),
                x.Id.ToString(),x.PaymentId.ToString(),x.BookingId.ToString(),x.Kind,x.Status,x.AmountIrr.ToString(),
                x.Provider,x.Reference,x.Payer,x.Host,x.Title,x.Review,x.Mismatch?"دارد":"ندارد");
            End();End();
        }
        return Convert.ToBase64String(buffer.ToArray());
    }
}
