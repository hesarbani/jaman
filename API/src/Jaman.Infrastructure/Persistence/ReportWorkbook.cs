using System.Globalization;
using System.IO.Compression;
using System.Xml;
using Jaman.Application.Stays;

namespace Jaman.Infrastructure.Persistence;

public sealed class ReportWorkbook : IReportWorkbook
{
    const string Ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const string Rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    static readonly CultureInfo Inv=CultureInfo.InvariantCulture;
    static readonly string[] Columns=["تعداد ردیف","دریافت موفق","استرداد موفق","تسویه پرداخت‌شده","خالص جریان نقدی",
        "کمیسیون ثبت‌شده","استرداد در انتظار","تسویه در انتظار"];
    static string Kind(string? key)=>key switch {
        "capture"=>"دریافت موفق","refund"=>"استرداد موفق","payout"=>"تسویه پرداخت‌شده","commission"=>"کمیسیون ثبت‌شده",
        "pendingRefund"=>"استرداد در انتظار","pendingPayout"=>"تسویه در انتظار",_=>"همه انواع"};
    static string[] Values(FinancialTotals t)=>[t.Count.ToString(Inv),t.Captured,t.Refunded,t.Paid,t.Net,t.Commission,t.PendingRefund,t.PendingPayout];
    static string Date(DateOnly day)=>day.ToString("yyyy-MM-dd",Inv);
    static string Local(DateTime utc)=>FinancialReports.Tehran(utc).ToString("yyyy-MM-dd HH:mm:ss",Inv);

    public string Create(FinancialReport r,bool details)
    {
        string[] names=details?["خلاصه مالی","روزانه","مالکان","ریز اسناد"]:["خلاصه مالی","روزانه"];
        using var buffer=new MemoryStream();
        using(var zip=new ZipArchive(buffer,ZipArchiveMode.Create,true))
        {
            void Part(string path,string content)
            {
                using var writer=new StreamWriter(zip.CreateEntry(path).Open());
                writer.Write(content);
            }
            string Sheets(Func<int,string> value)=>string.Concat(Enumerable.Range(1,names.Length).Select(value));
            Part("[Content_Types].xml",$"""
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                <Default Extension="xml" ContentType="application/xml"/>
                <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                {Sheets(i=>$"<Override PartName=\"/xl/worksheets/sheet{i}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>")}
                </Types>
                """);
            Part("_rels/.rels",$"""
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                <Relationship Id="rId1" Type="{Rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>
                """);
            Part("xl/_rels/workbook.xml.rels",$"""
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                {Sheets(i=>$"<Relationship Id=\"rId{i}\" Type=\"{Rel}/worksheet\" Target=\"worksheets/sheet{i}.xml\"/>")}
                <Relationship Id="style" Type="{Rel}/styles" Target="styles.xml"/></Relationships>
                """);
            Part("xl/workbook.xml",$"""
                <workbook xmlns="{Ns}" xmlns:r="{Rel}"><sheets>
                {Sheets(i=>$"<sheet name=\"{names[i-1]}\" sheetId=\"{i}\" r:id=\"rId{i}\"/>")}
                </sheets></workbook>
                """);
            Part("xl/styles.xml",$"""
                <styleSheet xmlns="{Ns}">
                <fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts>
                <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
                <fill><patternFill patternType="solid"><fgColor rgb="FF00694F"/><bgColor indexed="64"/></patternFill></fill>
                <fill><patternFill patternType="solid"><fgColor rgb="FFECF7F2"/><bgColor indexed="64"/></patternFill></fill></fills>
                <borders count="1"><border/></borders>
                <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
                <cellXfs count="5">
                <xf xfId="0" fontId="0" fillId="0" borderId="0" numFmtId="0"/>
                <xf xfId="0" fontId="1" fillId="2" borderId="0" numFmtId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
                <xf xfId="0" fontId="0" fillId="0" borderId="0" numFmtId="3" applyNumberFormat="1"/>
                <xf xfId="0" fontId="0" fillId="3" borderId="0" numFmtId="0" applyFill="1"/>
                <xf xfId="0" fontId="0" fillId="3" borderId="0" numFmtId="3" applyFill="1" applyNumberFormat="1"/>
                </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>
                """);

            void Write(int index,string[] header,int[] widths,IEnumerable<string[]> rows,Func<int,int,bool> isNumber)
            {
                using var stream=zip.CreateEntry($"xl/worksheets/sheet{index}.xml").Open();
                using var xml=XmlWriter.Create(stream);
                void Start(string tag)=>xml.WriteStartElement(tag,Ns);
                void Attr(string k,object v)=>xml.WriteAttributeString(k,Convert.ToString(v,Inv));
                void End()=>xml.WriteEndElement();
                Start("worksheet");Start("sheetViews");Start("sheetView");Attr("workbookViewId",0);Attr("rightToLeft",1);
                Start("pane");Attr("ySplit",1);Attr("topLeftCell","A2");Attr("activePane","bottomLeft");Attr("state","frozen");End();End();End();
                Start("cols");
                for(int i=0;i<header.Length;i++)
                {
                    Start("col");Attr("min",i+1);Attr("max",i+1);Attr("width",i<widths.Length?widths[i]:26);Attr("customWidth",1);End();
                }
                End();Start("sheetData");
                int row=0;
                foreach(var cells in rows.Prepend(header))
                {
                    row++;
                    Start("row");Attr("r",row);Attr("ht",row==1?30:21);Attr("customHeight",1);
                    for(int i=0;i<cells.Length;i++)
                    {
                        var v=cells[i];
                        // Only explicitly typed values within Excel's integer precision are numeric.
                        var numeric=row>1 && isNumber(row,i) && v.TrimStart('-').Length<=15 && decimal.TryParse(v,NumberStyles.AllowLeadingSign,Inv,out _);
                        Start("c");Attr("r",$"{(char)('A'+i)}{row}");
                        Attr("s",row==1?1:numeric?(row%2==0?4:2):(row%2==0?3:0));
                        if(numeric)xml.WriteElementString("v",Ns,v);
                        else
                        {
                            Attr("t","inlineStr");Start("is");xml.WriteElementString("t",Ns,string.Concat(v.Where(XmlConvert.IsXmlChar)));End();
                        }
                        End();
                    }
                    End();
                }
                End();
                if(index>1){Start("autoFilter");Attr("ref",$"A1:{(char)('A'+header.Length-1)}{row}");End();}
                End();
            }
            var totals=Values(r.Totals);
            var summary=Columns.Select((name,i)=>new[]{name,totals[i]}).ToList();
            summary.AddRange(new string[][]{
                ["شروع و پایان به وقت تهران",Date(r.Range.From)+" / "+Date(r.Range.To)],
                ["مالک",r.Range.Owner??"همه مالکان"],["نوع سند",Kind(r.Range.Kind)],["زمان تهیه به وقت تهران",Local(r.GeneratedUtc)],
                ["واحد","ریال · مقادیر بیش از ۱۵ رقم برای حفظ دقت به صورت متن درج می‌شوند."],
                ["خالص جریان نقدی","دریافت موفق منهای استرداد موفق و تسویه پرداخت‌شده در محدوده فیلتر"],
                ["کمیسیون","مبلغ ثبت‌شده برای رزروهای اکنون تأییدشده، مستقل از وصول وجه"],
                ["در انتظار","درخواست‌های ثبت‌شده در بازه که اکنون باز هستند."],
                ["شناسه نسخه گزارش",r.Fingerprint]});
            Write(1,["گزارش مالی جامان","مقدار یا توضیح"],[34,92],summary,(row,col)=>row<=Columns.Length+1 && col==1);
            Write(2,["روز تهران",..Columns],[20,16],r.Days.Select(d=>new[]{Date(d.Day)}.Concat(Values(d.Totals)).ToArray()),(_,col)=>col>0);
            if(details)
            {
                Write(3,["شناسه مالک","مالک",..Columns],[29,30,16],r.Owners.Select(h=>new[]{h.Id,h.Name}.Concat(Values(h.Totals)).ToArray()),(_,col)=>col>1);
                Write(4,["زمان تهران","نوع سند","شناسه سند","شناسه رزرو","شناسه مالک","مالک","مبلغ ریال","درگاه","مرجع درگاه"],
                    [26,25,42,42,27,30,26,26,40],r.Items.Select(x=>new[]{Local(x.AtUtc),Kind(x.Kind),x.Id.ToString(),x.BookingId?.ToString()??"",
                        x.Owner,x.Name,x.AmountIrr.ToString(Inv),x.Provider??"",x.Reference??""}),(_,col)=>col==6);
            }
        }
        return Convert.ToBase64String(buffer.ToArray());
    }
}
