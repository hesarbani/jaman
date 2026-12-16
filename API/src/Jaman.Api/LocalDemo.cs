using Jaman.Domain;
using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

public static class LocalDemo
{
    public static async Task SeedDisputes(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Dispute>().AnyAsync())return;
        var bookings=await (from b in db.Bookings join s in db.Stays on b.StayId equals s.Id
            where s.Owner=="host"&&s.Status=="published"&&b.Guest=="guest"&&b.Status=="confirmed"
            orderby b.Arrival select b).Take(5).ToArrayAsync();
        var now=DateTime.UtcNow;
        string[] titles=["تفاوت امکانات با آگهی","زمان تحویل کلید","هزینه نظافت اضافه","آسیب به مبلمان","درخواست بررسی لغو"];
        string[] bodies=["در توضیحات اقامتگاه پارکینگ اختصاصی ذکر شده بود ولی در زمان تحویل در دسترس نبود.",
            "زمان ورود اعلام‌شده با هماهنگی قبلی ما مطابقت ندارد.","درخواست هزینه نظافت در صورتحساب اولیه نبود. لطفاً بررسی کنید.",
            "پس از تخلیه اقامتگاه یکی از صندلی‌ها آسیب دیده بود.","درباره شرایط لغو و مهلت اطلاع‌رسانی توافق کردیم."];
        for(int i=0;i<bookings.Length;i++)
        {
            var b=bookings[i];
            var role=i==3?"host":"guest";
            var start=now.AddHours(-new[]{28,4,10,1,48}[i]);
            var d=new Dispute{BookingId=b.Id,GuestId=b.Guest,HostId="host",OpenedBy=role,Subject=titles[i],
                Category=new[]{"listing","access","payment","damage","cancellation"}[i],CreatedUtc=start};
            db.Add(d);
            void Step(string actor,string action,string text,int minute=0)
            {
                var cmd=new Jaman.Application.Stays.DisputeCommand(d.Id,action,d.Revision,text,
                    Priority:"high",AmountIrr:Math.Min(1000000,b.TotalIrr),Outcome:"agreement");
                var a=new Jaman.Application.Stays.Actor(actor,actor,actor){Permissions=["disputes.manage"]};
                db.Add(Jaman.Application.Stays.DisputeHandler.Apply(a,d,b,cmd,false,start.AddMinutes(minute)));
            }
            Step(role,"open",bodies[i]);
            if(i==3)continue;
            Step("admin","claim","پرونده برای بررسی پذیرفته شد.",5);
            if(i==1){Step("admin","priority","نزدیک بودن زمان ورود",8);Step("admin","askHost","زمان تحویل را اعلام کنید.",10);}
            if(i==2)Step("admin","refer","تطبیق ریز مبلغ با صورتحساب رزرو",10);
            if(i==4)Step("admin","resolve","توافق طرفین ثبت شد و نیازی به اقدام مالی نیست.",10);
        }
        await db.SaveChangesAsync();
    }

    public static async Task SeedCampaigns(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Campaigns>().AnyAsync())return;
        var stays=await db.AvailableStays.Where(s=>s.Owner=="host").Select(s=>s.Id).ToArrayAsync();
        if(stays.Length==0)return;
        var now=DateTime.UtcNow;
        foreach(var k in new[]{0,1,2,3})
        {
            var c=new Campaigns{Name=new[]{"سفرهای زمستانی","تعطیلات آخر هفته","اقامت طولانی","جشنواره پاییز"}[k],
                OwnerId=k==1?"host":null,Enabled=k!=2,BudgetIrr=500000000,StartsUtc=now.AddDays(k==1?7:-30),
                EndsUtc=now.AddDays(k==3?-1:30),Revision=1};
            db.Add(c);
            foreach(var id in stays)db.Add(new CampaignStays{CampaignId=c.Id,StayId=id});
            db.Add(new Discounts{CampaignId=c.Id,Code=new[]{"JAMAN10","WEEKEND","LONGSTAY","AUTUMN"}[k],
                PercentBps=1000,MaxUses=100,MinNights=k==2?4:1,PerGuest=2,CapIrr=10000000});
            if(k==0)db.Add(new Discounts{CampaignId=c.Id,Code="TRIP500",FixedIrr=5000000,MaxUses=25,MinNights=2,PerGuest=1});
        }
        await db.SaveChangesAsync();
    }

    public static async Task SeedReviews(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Bookings.AnyAsync(x=>x.RequestKey=="review-demo-0"))return;
        var stays=await db.Stays.AsNoTracking().Where(x=>x.Owner=="host"&&x.Status=="published"&&
            x.Description=="نمونه آزمایشی اقامتگاه مستقل با آشپزخانه، پارکینگ و حیاط اختصاصی.").OrderBy(x=>x.Title).ToArrayAsync();
        if(stays.Length==0)return;
        var today=scope.ServiceProvider.GetRequiredService<Jaman.Application.Stays.WorkspaceHandler>().Today;
        string[] texts=["فضای حیاط آرام بود و آشپزخانه وسایل کافی داشت.","برای پیدا کردن ورودی به راهنمایی بیشتری نیاز داشتیم.",
            "اتاق‌ها تمیز بودند و تحویل کلید به‌موقع انجام شد.","نظافت اتاق هنگام ورود رضایت‌بخش نبود.","محیط دنج و مناسب سفر خانوادگی بود."];
        for(var i=0;i<=texts.Length;i++)
        {
            var s=stays[i%stays.Length];
            var day=today.AddDays(-6-i*3);
            if(await db.Nights.AnyAsync(x=>x.StayId==s.Id&&x.Night==day))return;
            var at=DateTime.UtcNow.AddDays(-3-i*3);
            var b=new Reservation{StayId=s.Id,Guest="guest",Title=s.Title,Arrival=day,Departure=day.AddDays(1),RequestKey="review-demo-"+i,
                Guests=2,TotalIrr=s.RateIrr,CreatedUtc=at.AddDays(-10),Status="confirmed"};
            db.AddRange(b,new OccupiedNight(s.Id,day,b.Id));
            if(i==texts.Length)continue;
            var r=new Reviews{BookingId=b.Id,Rating=new[]{5,3,4,2,5}[i],Body=texts[i],CreatedUtc=at,Revision=1,
                Status=i==0?"pending":i==3?"rejected":"published",Decision=i==3?"بررسی مجدد توضیحات نظافت لازم است":null};
            if(i==1)r.Issue="report";
            if(i==3)r.Issue="appeal";
            if(i==2||i==4){r.HostReply="از همراهی شما سپاسگزاریم.";r.ReplyStatus=i==2?"pending":"published";r.RepliedUtc=at.AddHours(3);}
            db.Add(r);
            db.Add(new AuditEntry(Guid.NewGuid(),i==1?"host":"guest",i==1?"review.report":i==3?"review.appeal":"review.submit",
                r.Id,at,i==1?"نشانی دقیق پیش از ورود ارسال شد.":i==3?"لطفاً گزارش نظافت هنگام تحویل را بررسی کنید.":""){Revision=1,Target=s.Title});
        }
        await Save(db);
    }

    public static async Task SeedAmenities(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Amenities>().AnyAsync())return;
        var samples=await db.Stays.Where(x=>x.Description=="نمونه آزمایشی اقامتگاه مستقل با آشپزخانه، پارکینگ و حیاط اختصاصی.").ToListAsync();
        var order=0;
        foreach(var (name,category,icon) in new[]{
            ("آشپزخانه","kitchen","kitchen"),("پارکینگ","general","car"),("حیاط اختصاصی","outdoor","tree"),
            ("اینترنت بی‌سیم","general","wifi"),("استخر","outdoor","pool"),("تلویزیون","entertainment","tv"),
            ("یخچال","kitchen","fridge"),("کولر گازی","climate","snow"),("بخاری","climate","heat"),
            ("ماشین لباسشویی","bath","washer"),("کپسول آتش نشانی","safety","fire"),("آسانسور","access","lift")})
        {
            var item=new Amenities{Name=name,Category=category,Icon=icon,SortOrder=++order*10};
            db.Add(item);
            if(order<=3)foreach(var s in samples)db.Add(new StayAmenities{StayId=s.Id,AmenityId=item.Id});
        }
        await db.SaveChangesAsync();
    }

    public static async Task SeedLocations(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Provinces>().AnyAsync())return;
        var stays=await db.Stays.Where(x=>x.CityId==null).ToArrayAsync();
        foreach(var group in new[]{new[]{"مازندران","رامسر","نوشهر","چالوس"},new[]{"گیلان","ماسال","لاهیجان"},new[]{"هرمزگان","کیش"}})
        {
            var province=new Provinces{Name=group[0]};
            db.Add(province);
            foreach(var name in group.Skip(1))
            {
                var city=new Cities{Name=name,ProvinceId=province.Id};
                db.Add(city);
                db.Add(new Districts{CityId=city.Id,Name="منطقه نمونه"});
                foreach(var s in stays.Where(s=>s.City==name))s.CityId=city.Id;
            }
        }
        await db.SaveChangesAsync();
    }

    public static async Task Initialize(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<JamanDbContext>();

        if (await db.Stays.AnyAsync()) return;
        if (File.Exists("jaman-demo-v2.db"))
        {
            if (db.Database.IsSqlServer()) SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_winsqlite3());
            await using var legacy = new JamanDbContext(new DbContextOptionsBuilder<JamanDbContext>()
                .UseSqlite("Data Source=jaman-demo-v2.db;Mode=ReadOnly").Options);
            db.AddRange(await legacy.Stays.FromSqlRaw("SELECT *, NULL AS CityId, NULL AS DistrictId, NULL AS PolicyId FROM Stays").AsNoTracking().ToListAsync());
            db.AddRange(await legacy.Bookings.FromSqlRaw("SELECT *, NULL AS PolicyId FROM Bookings").AsNoTracking().ToListAsync());
            db.AddRange(await legacy.Nights.AsNoTracking().ToListAsync());
            db.AddRange(await legacy.Tickets.FromSqlRaw("SELECT *, '' AS Subject, 'normal' AS Priority, 'support' AS Department, CASE WHEN Reply='' THEN 'open' ELSE 'waiting' END AS State, NULL AS AssigneeId, 0 AS Revision, NULL AS UpdatedUtc, NULL AS ClosedUtc, NULL AS ResponseStartUtc FROM Tickets").AsNoTracking().ToListAsync());
            db.AddRange(await legacy.PropertyDrafts.AsNoTracking().ToListAsync());
            db.AddRange(await legacy.Set<AuditEntry>().FromSqlRaw("SELECT *, NULL AS ActorRole, NULL AS ActorName, NULL AS Target, NULL AS RequestId, NULL AS Revision, NULL AS StatusCode, NULL AS SessionId FROM AuditEntry").AsNoTracking().ToListAsync());
            await Save(db);
            return;
        }
        string[] titles = ["ویلا جنگلی توتستان", "کلبه چوبی شاندرمن", "ویلا ساحلی آفتاب", "خانه باغ بهار", "ویلا مدرن باران", "کلبه جنگلی نارون"];
        string[] cities = ["رامسر", "ماسال", "کیش", "لاهیجان", "نوشهر", "چالوس"];
        for (int i = 0; i < titles.Length; i++)
            db.Stays.Add(new Stay
            {
                Title = titles[i],
                City = cities[i],
                Kind = i is 1 or 5 ? "کلبه" : "ویلا",
                Owner = i % 3 == 2 ? "host2" : "host",
                Picture = i % 4,
                RateIrr = (25 + i * 5) * 1000000L,
                Capacity = 4 + i,
                Status = i < 4 ? "published" : "pending",
                Description = "نمونه آزمایشی اقامتگاه مستقل با آشپزخانه، پارکینگ و حیاط اختصاصی."
            });
        db.Tickets.Add(new Ticket { Sender = "guest", Message = "چطور می‌توانم تاریخ رزرو را تغییر بدهم؟" });
        db.Tickets.Add(new Ticket { Sender = "host", Message = "راهنمای انتشار اقامتگاه دوم را می‌خواهم." });
        db.Tickets.Add(new Ticket { Sender = "guest2", State="waiting", Message = "آیا امکان رزرو هم‌زمان دو ویلا وجود دارد؟", Reply = "بله، برای هر ویلا درخواست جدا ثبت کنید." });
        var samples = db.Stays.Local.Where(s => s.Status == "published").ToArray();
        var today = scope.ServiceProvider.GetRequiredService<Jaman.Application.Stays.WorkspaceHandler>().Today;
        for (int i = 0; i < 17; i++)
        {
            var s = samples[i % samples.Length];
            var start = today.AddDays(i * 3 + 4);
            var booking = new Reservation
            {
                Title = s.Title,
                StayId = s.Id,
                Guest = i % 2 == 0 ? "guest" : "guest2",
                Arrival = start,
                Departure = start.AddDays(2),
                Guests = 2,
                TotalIrr = 2 * s.RateIrr,
                CreatedUtc = i % 4 == 0 ? DateTime.UtcNow.AddMinutes(-2) : DateTime.UtcNow.AddDays(-28 + (int)(28 * Math.Sqrt(i / 16.0))),
                Status = i % 9 == 0 ? "cancelled" : i % 4 == 0 ? "requested" : "confirmed"
            };
            db.Bookings.Add(booking);
            if (booking.Status != "cancelled")
            {
                db.Nights.Add(new OccupiedNight(s.Id, start, booking.Id));
                db.Nights.Add(new OccupiedNight(s.Id, start.AddDays(1), booking.Id));
            }
        }
        await Save(db);
    }

    // Invoked only inside the loopback-only LocalDemo branch, never from production startup.
    public static async Task Finance(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Payments>().AnyAsync())return;
        var bookings=await db.Bookings.Where(x=>x.Guest=="guest" || x.Guest=="guest2")
            .OrderBy(x=>x.CreatedUtc).Take(17).ToArrayAsync();
        var now=DateTime.UtcNow;
        for(int i=0;i<bookings.Length;i++)
        {
            var b=bookings[i];
            var status=b.Status=="cancelled"?"refunded":b.Status=="requested"?"pending":
                i switch {1=>"failed",2=>"partial",5=>"expired",_=>"paid"};
            var time=b.CreatedUtc.AddSeconds(1);
            if(time.AddSeconds(3)>now)continue;
            var p=new Payments {BookingId=b.Id,AmountIrr=b.TotalIrr,Provider="Jaman-Sandbox",RequestKey="sample-"+b.Id,
                CreatedUtc=time,Status=status};
            db.Add(p);
            PaymentTransactions Entry(string kind,string result,long amount,int minutes)
            {
                var t=new PaymentTransactions{PaymentId=p.Id,AmountIrr=amount,Provider=p.Provider,Kind=kind,Status=result,
                    ExternalId=$"TEST-{81000+i*10+minutes}",CreatedUtc=time.AddSeconds(minutes)};
                db.Add(t);
                return t;
            }
            var successful=status is "paid" or "refunded" or "partial";
            Entry("authorize",successful?"success":status=="pending"?"pending":"failed",b.TotalIrr,1);
            if(!successful)continue;
            Entry("capture","success",i==3?b.TotalIrr-10000:b.TotalIrr,2);
            if(status is "partial" or "refunded")
            {
                var t=Entry("refund","success",status=="partial"?b.TotalIrr/2:b.TotalIrr,3);
                db.Add(new Refunds{PaymentId=p.Id,BookingId=b.Id,AmountIrr=t.AmountIrr,Status="paid",RequestKey="sample-refund-"+b.Id,
                    TransactionId=t.Id,CreatedUtc=t.CreatedUtc});
            }
        }
        await db.SaveChangesAsync();
    }

    public static async Task WalletSamples(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Wallets>().AnyAsync())return;
        var now=DateTime.UtcNow;
        Wallets Wallet(string code,string kind,string? owner=null)
        {
            var w=new Wallets{Code=code,Kind=kind,UserId=owner,CreatedUtc=now.AddDays(-12)};
            db.Add(w);
            return w;
        }
        void Post(Wallets from,Wallets to,long amount,int days)
        {
            db.Add(new LedgerTransfers{DebitId=from.Id,CreditId=to.Id,AmountIrr=amount,PostedUtc=now.AddDays(-days),
                RequestKey="demo-wallet-"+Guid.NewGuid().ToString("N")});
        }
        var clearing=Wallet("DEMO-CLEARING","clearing");
        var platform=Wallet("DEMO-ADJUSTMENTS","platform");
        var guest=Wallet("W-1001","guest","guest");
        var second=Wallet("W-1002","guest","guest2");
        var host=Wallet("W-2001","host","host");
        var other=Wallet("W-2002","host","host2");
        Post(clearing,platform,250000000,11);
        Post(clearing,guest,80000000,10);
        Post(guest,host,30000000,8);
        Post(clearing,second,65000000,7);
        Post(second,other,42000000,5);
        Post(host,guest,3000000,4);
        var bank=new BankAccounts{UserId="host",LastFour="0000",ProviderToken="demo-wallet-"+Guid.NewGuid().ToString("N")};
        db.Add(bank);
        db.Add(new Settlements{WalletId=host.Id,UserId="host",BankAccountId=bank.Id,AmountIrr=5000000,Status="pending",
            RequestKey="demo-settlement-"+Guid.NewGuid().ToString("N"),CreatedUtc=now.AddDays(-2)});
        await db.SaveChangesAsync();
    }

    public static async Task BankSample(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<ReconciliationRun>().AnyAsync())return;
        var t=await db.Set<PaymentTransactions>().AsNoTracking().SingleOrDefaultAsync(x=>x.ExternalId=="DEMO-REFUND-01" && x.Provider=="Jaman-Sandbox");
        if(t==null)return;
        var day=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(t.CreatedUtc,TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran")));
        var d=day.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture);
        var s=new Jaman.Application.Stays.BankStatement(day,"bank",t.Provider,
            $"date,reference,kind,amountIrr\n{d},{t.ExternalId},capture,{t.AmountIrr-10000}\n{d},DEMO-EXTRA-01,refund,500000");
        var id=Guid.NewGuid();
        var preview=await db.Preview(s,id,default);
        await db.SaveReconciliation(new Jaman.Application.Stays.Actor("admin","admin","admin"),
            new(Guid.NewGuid(),"import","صورت‌حساب ساختگی برای تمرین رسیدگی به اختلاف",id,0,null,s,preview.Fingerprint),default);
    }

    public static async Task RefundSample(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        if(await db.Set<Payments>().AnyAsync(x=>x.RequestKey=="demo-refund-payment"))return;
        var clearing=await db.Set<Wallets>().SingleOrDefaultAsync(x=>x.Code=="DEMO-CLEARING" && x.Kind=="clearing");
        var platform=await db.Set<Wallets>().SingleOrDefaultAsync(x=>x.Code=="DEMO-ADJUSTMENTS" && x.Kind=="platform");
        if(clearing==null || platform==null)return;
        var now=DateTime.UtcNow;
        var day=scope.ServiceProvider.GetRequiredService<Jaman.Application.Stays.WorkspaceHandler>().Today.AddDays(-7);
        var stay=new Stay{Owner="host",Title="کلبه نمونه استرداد",City="رامسر",Kind="ویلا",Description="آرشیو آزمایشی",Capacity=2,
            RateIrr=20000000,Status="rejected",Reason="نمونه آرشیوی خارج از فهرست فروش"};
        var b=new Reservation{StayId=stay.Id,Guest="guest",Title=stay.Title,Arrival=day,Departure=day.AddDays(1),
            Guests=1,TotalIrr=20000000,CreatedUtc=now.AddDays(-14),Status="cancelled",Reason="لغو آزمایشی مسافر"};
        var cancel=new Cancellations{BookingId=b.Id,ActorId=b.Guest,Reason=b.Reason,RefundIrr=16000000,CreatedUtc=now.AddDays(-12)};
        var payment=new Payments{BookingId=b.Id,AmountIrr=b.TotalIrr,Status="paid",RequestKey="demo-refund-payment",Provider="Jaman-Sandbox",CreatedUtc=b.CreatedUtc};
        var entry=new PaymentTransactions{PaymentId=payment.Id,Kind="capture",AmountIrr=b.TotalIrr,Status="success",CreatedUtc=b.CreatedUtc.AddSeconds(1),
            Provider=payment.Provider,ExternalId="DEMO-REFUND-01"};
        db.AddRange(stay,b,cancel,payment,entry,new LedgerTransfers{DebitId=clearing.Id,CreditId=platform.Id,AmountIrr=b.TotalIrr,TransactionId=entry.Id,
            PostedUtc=entry.CreatedUtc,RequestKey="demo-refund-receipt"},
            new BookingCharges{BookingId=b.Id,Night=b.Arrival,RateIrr=b.TotalIrr,Source="legacy"},
            new Refunds{BookingId=b.Id,PaymentId=payment.Id,CancellationId=cancel.Id,AmountIrr=12000000,
                RequestKey="demo-refund-pending",Status="pending",CreatedUtc=now.AddDays(-1)});
        await db.SaveChangesAsync();
    }

    public static async Task PayoutSample(IServiceProvider services)
    {
        using var scope=services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<JamanDbContext>();
        const string user="demo-payout";
        if(await db.Set<Users>().AnyAsync(x=>x.Id==user))return;
        var clearing=await db.Set<Wallets>().SingleOrDefaultAsync(x=>x.Code=="DEMO-CLEARING" && x.Kind=="clearing");
        if(clearing==null)return;
        var now=DateTime.UtcNow;
        var today=scope.ServiceProvider.GetRequiredService<Jaman.Application.Stays.WorkspaceHandler>().Today;
        db.Add(new Users{Id=user,DisplayName="مالک نمونه تسویه",Enabled=true,CreatedUtc=now.AddDays(-40)});
        db.Add(new UserRoles{UserId=user,RoleId="host"});
        db.Add(new HostProfiles{UserId=user,VerifiedUtc=now.AddDays(-35)});
        var wallet=new Wallets{Kind="host",UserId=user,Code="DEMO-PAYOUT",CreatedUtc=now.AddDays(-34)};
        var bank=new BankAccounts{UserId=user,LastFour="0042",ProviderToken="sandbox-"+Guid.NewGuid().ToString("N"),VerifiedUtc=now.AddDays(-30)};
        var stay=new Stay{Owner=user,Title="خانه باغ نمونه تسویه",City="رامسر",Kind="ویلا",Description="آرشیو آزمایشی",Capacity=2,
            RateIrr=30000000,Status="rejected",Reason="نمونه آرشیوی خارج از فهرست فروش"};
        var b=new Reservation{StayId=stay.Id,Guest="guest",Title=stay.Title,Arrival=today.AddDays(-20),Departure=today.AddDays(-19),
            Guests=1,TotalIrr=30000000,CreatedUtc=now.AddDays(-23),Status="confirmed"};
        var fee=new Commissions{BookingId=b.Id,AmountIrr=3000000,RateBps=1000,BaseIrr=b.TotalIrr,CreatedUtc=b.CreatedUtc};
        var payment=new Payments{BookingId=b.Id,AmountIrr=b.TotalIrr,Status="paid",RequestKey="demo-payout-payment",Provider="Jaman-Sandbox",CreatedUtc=b.CreatedUtc};
        var capture=new PaymentTransactions{PaymentId=payment.Id,Kind="capture",AmountIrr=b.TotalIrr,Status="success",CreatedUtc=b.CreatedUtc.AddSeconds(1),
            Provider=payment.Provider,ExternalId="DEMO-PAYOUT-42"};
        var transfer=new LedgerTransfers{DebitId=clearing.Id,CreditId=wallet.Id,AmountIrr=27000000,TransactionId=capture.Id,
            PostedUtc=now.AddDays(-18),RequestKey="demo-payout-net"};
        var s=new Settlements{WalletId=wallet.Id,UserId=user,BankAccountId=bank.Id,AmountIrr=transfer.AmountIrr,
            Status="pending",RequestKey="demo-payout-request",CreatedUtc=now.AddDays(-1)};
        db.AddRange(wallet,bank,stay,b,fee,payment,capture,transfer,s,
            new BookingCharges{BookingId=b.Id,Night=b.Arrival,RateIrr=b.TotalIrr,Source="legacy"},
            new SettlementItems{BookingId=b.Id,SettlementId=s.Id,AmountIrr=s.AmountIrr});
        await db.SaveChangesAsync();
    }

    static async Task Save(JamanDbContext db)
    {
        foreach (var b in db.Bookings.Local.ToArray())
        {
            var length = b.Departure.DayNumber - b.Arrival.DayNumber;
            for (var day = b.Arrival; day < b.Departure; day = day.AddDays(1))
                db.Add(new BookingCharges { BookingId = b.Id, Night = day, Source = "legacy",
                    RateIrr = b.TotalIrr / length + (day == b.Arrival ? b.TotalIrr % length : 0) });
        }
        await db.SaveChangesAsync();
    }
}
