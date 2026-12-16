namespace Jaman.Application.Stays;

internal record AiExample(AiInput Input,string Description,int[] Defaults,Func<int[],bool> Valid,Func<int[],string> Format);
internal static class AiExamples
{
    // Only closed categories and bounded numeric data leave this layer. Text and identifiers are never forwarded.
    public static AiExample Build(AiCommand c)
    {
        string cat=c.Category??"";
        var n=c.Value;
        var input=new AiInput(c.Feature,cat,n,0,0);
        if(c.Feature=="trip"&&cat is "nature" or "culture" or "family"&&n is >=1 and <=3)
        {
            string[] places=["گردش در طبیعت","بازدید از موزه","بازار محلی","پارک خانوادگی","غذای محلی","بازدید از بافت تاریخی","پیاده‌روی","فعالیت کودک","استراحت در اقامتگاه"];
            int[] order=cat switch{"nature"=>[0,6,4,3,2,8,5,1,7],"culture"=>[5,1,2,4,6,8,0,3,7],_=>[3,7,8,0,4,2,6,1,5]};
            return new(input,$"سفر {n} روزه · "+(cat=="nature"?"طبیعت":cat=="culture"?"فرهنگی":"خانوادگی"),
                order[..(n*3)],v=>v.Length==3*n&&v.Distinct().Count()==v.Length&&v.All(i=>i>=0&&i<places.Length),
                v=>string.Join("\n",v.Chunk(3).Select((day,i)=>$"روز {i+1} · "+string.Join("، ",day.Select(k=>places[k])))));
        }
        if(c.Feature=="price"&&cat is "low" or "normal" or "high"&&c.Min>=1&&c.Min<=n&&n<=c.Max&&c.Max<=1000000000)
        {
            var demand=cat=="low"?"کم":cat=="high"?"زیاد":"عادی";
            var price=Math.Clamp(n*(cat=="low"?90L:cat=="high"?110L:100L)/100,c.Min,c.Max);
            return new(input with{Min=c.Min,Max=c.Max},$"پایه {n:N0} · بازه {c.Min:N0} تا {c.Max:N0} تومان · تقاضای {demand}",
                [(int)price],v=>v.Length==1&&v[0]>=c.Min&&v[0]<=c.Max,
                v=>$"پیشنهاد هر شب {v[0]:N0} تومان · با تقاضای {demand}، {Math.Abs(v[0]-n):N0} تومان "+(v[0]==n?"تغییر نسبت به پایه":v[0]>n?"بالاتر از پایه":"پایین‌تر از پایه"));
        }
        if(c.Feature=="ticket"&&cat is "booking" or "refund" or "access"&&n is >=1 and <=3)
        {
            string[] steps=["بررسی وضعیت رزرو","پیگیری گردش مالی","بررسی دسترسی حساب","ارجاع به پشتیبان ارشد"];
            var t=cat=="booking"?0:cat=="refund"?1:2;
            var text=new[]{"ابهام در رزرو","پیگیری استرداد","مشکل ورود"}[t]+" · اولویت "+new[]{"عادی","بالا","فوری"}[n-1];
            return new(input,text,[n==3?3:t],v=>v.Length==1&&(v[0]==t||v[0]==3),v=>text+" · اقدام پیشنهادی برای پشتیبان ‌ "+steps[v[0]]);
        }
        if(c.Feature=="risk"&&cat is "login" or "cancel" or "payment"&&n is >=1 and <=100)
        {
            var text=$"{n} مورد "+(cat=="login"?"ورود ناموفق":cat=="cancel"?"لغو رزرو":"پرداخت ناموفق")+" در یک ساعت";
            return new(input,text,[n>=10?2:n>=4?1:0],v=>v.Length==1&&v[0] is >=0 and <=2,
                v=>"سطح اولیه ریسک ‌ "+new[]{"پایین","متوسط","بالا"}[v[0]]+" · "+text+" · نیازمند بررسی کارشناس");
        }
        throw new RequestError("داده‌های سناریو یا محدوده مقادیر معتبر نیستند");
    }
}
