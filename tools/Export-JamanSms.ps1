$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot
$rows = Get-Content (Join-Path $root 'API/src/Jaman.Api/SmsTemplates.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$names = @($rows | ForEach-Object {
    if ($_.Code -ceq 'VerificationSms') { $_.Code } else { "jaman$($_.Code)" }
})
if (($names | Sort-Object -Unique).Count -ne $rows.Count -or ($names -cnotmatch '^(VerificationSms|jaman[A-Za-z0-9]+)$')) { throw 'Duplicate or invalid name' }
$output = Join-Path $root 'artifacts/Jaman-SMS.xlsx'
$temp = Join-Path $root ('artifacts/'+[guid]::NewGuid().ToString()+'.xlsx')
$book = [IO.Compression.ZipFile]::Open($temp,'Create')
function Write-JamanPart($part,$xml){
    $null = [xml]$xml
    $writer = [IO.StreamWriter]::new($book.CreateEntry($part).Open(),[Text.UTF8Encoding]::new($false))
    try { $writer.Write($xml) } finally { $writer.Dispose() }
}
function New-JamanRow($index,$cells,$style,$height) {
    $values = foreach($cell in $cells){
        '<c t="inlineStr" s="'+$style+'"><is><t xml:space="preserve">'+[Security.SecurityElement]::Escape($cell)+'</t></is></c>'
    }
    '<row r="'+$index+'" ht="'+$height+'" customHeight="1">'+($values -join '')+'</row>'
}
try {
    $ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    $rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    $pkg='http://schemas.openxmlformats.org/package/2006/relationships'
    Write-JamanPart '[Content_Types].xml' '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'
    Write-JamanPart '_rels/.rels' "<Relationships xmlns='$pkg'><Relationship Id='rId1' Type='$rel/officeDocument' Target='xl/workbook.xml'/></Relationships>"
    Write-JamanPart 'xl/workbook.xml' "<workbook xmlns='$ns' xmlns:r='$rel'><sheets><sheet name='پیامک‌های جامان' sheetId='1' r:id='rId1'/></sheets></workbook>"
    Write-JamanPart 'xl/_rels/workbook.xml.rels' "<Relationships xmlns='$pkg'><Relationship Id='rId1' Type='$rel/worksheet' Target='worksheets/sheet1.xml'/><Relationship Id='rId2' Type='$rel/styles' Target='styles.xml'/></Relationships>"
    $formats = foreach($i in 0,1,2){
        $font = [int]($i -eq 1)
        $fill = @(0,2,3)[$i]
        "<xf fontId='$font' fillId='$fill' borderId='0' numFmtId='0' xfId='0' applyAlignment='1' applyFill='1' applyFont='1'><alignment horizontal='center' vertical='center' wrapText='1'/></xf>"
    }
    Write-JamanPart 'xl/styles.xml' "<styleSheet xmlns='$ns'><fonts count='2'><font><sz val='11'/><name val='Tahoma'/></font><font><b/><sz val='11'/><color rgb='FFFFFFFF'/><name val='Tahoma'/></font></fonts><fills count='4'><fill><patternFill patternType='none'/></fill><fill><patternFill patternType='gray125'/></fill><fill><patternFill patternType='solid'><fgColor rgb='FF006857'/></patternFill></fill><fill><patternFill patternType='solid'><fgColor rgb='FFEAF6F3'/></patternFill></fill></fills><borders count='1'><border/></borders><cellStyleXfs count='1'><xf numFmtId='0' fontId='0' fillId='0' borderId='0'/></cellStyleXfs><cellXfs count='3'>$formats</cellXfs><cellStyles count='1'><cellStyle name='Normal' xfId='0' builtinId='0'/></cellStyles></styleSheet>"
    $i=1
    $data = New-JamanRow 1 @('نام الگوی کاوه‌نگار','مخاطب','متن کامل پیامک','متغیرها به ترتیب','ارسال در جامان') 1 32
    foreach($r in $rows){
        $i++
        $state = if($r.Code -eq 'VerificationSms'){'ورود هر سه پنل'}elseif($r.Live){'قابل فعال‌سازی'}else{'آماده ثبت، بدون ارسال'}
        $data += New-JamanRow $i @($names[$i-2],$r.Audience,$r.Text,$r.Tokens,$state) (($i%2)*2) ([Math]::Max(95,22*($r.Text.Split([char]10).Length+1)))
    }
    Write-JamanPart 'xl/worksheets/sheet1.xml' "<worksheet xmlns='$ns'><sheetViews><sheetView rightToLeft='1' workbookViewId='0'><pane ySplit='1' topLeftCell='A2' activePane='bottomLeft' state='frozen'/></sheetView></sheetViews><cols><col min='1' max='1' width='36' customWidth='1'/><col min='2' max='2' width='15' customWidth='1'/><col min='3' max='3' width='66' customWidth='1'/><col min='4' max='4' width='35' customWidth='1'/><col min='5' max='5' width='26' customWidth='1'/></cols><sheetData>$data</sheetData><autoFilter ref='A1:E$i'/></worksheet>"
} finally { $book.Dispose() }
Copy-Item -LiteralPath $temp -Destination $output -Force
Remove-Item -LiteralPath $temp
Write-Output "$($rows.Count) templates exported to $output"
