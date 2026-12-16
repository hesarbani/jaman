using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class GuestPriceAlerts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PriceAlerts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GuestId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    Arrival = table.Column<DateOnly>(type: "date", nullable: false),
                    Departure = table.Column<DateOnly>(type: "date", nullable: false),
                    Guests = table.Column<int>(type: "int", nullable: false),
                    DiscountCode = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    InitialIrr = table.Column<long>(type: "bigint", nullable: false),
                    CurrentIrr = table.Column<long>(type: "bigint", nullable: true),
                    LowestNotifiedIrr = table.Column<long>(type: "bigint", nullable: false),
                    TargetIrr = table.Column<long>(type: "bigint", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    CheckedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PriceAlerts", x => x.Id);
                    table.CheckConstraint("CK_PriceAlerts", "[Guests]>0 AND [Departure]>[Arrival] AND [InitialIrr]>0 AND [LowestNotifiedIrr]>=0 AND [LowestNotifiedIrr]<=[InitialIrr] AND ([CurrentIrr] IS NULL OR [CurrentIrr]>=0) AND ([TargetIrr] IS NULL OR ([TargetIrr]>0 AND [TargetIrr]<[InitialIrr])) AND [Status] IN ('active','paused','expired')");
                    table.ForeignKey(
                        name: "FK_PriceAlerts_Stays_StayId",
                        column: x => x.StayId,
                        principalTable: "Stays",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PriceAlerts_Users_GuestId",
                        column: x => x.GuestId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PriceAlertEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AlertId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: true),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PriceAlertEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PriceAlertEvents_PriceAlerts_AlertId",
                        column: x => x.AlertId,
                        principalTable: "PriceAlerts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PriceAlertEvents_AlertId_Revision",
                table: "PriceAlertEvents",
                columns: new[] { "AlertId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PriceAlerts_GuestId_StayId_Arrival_Departure_Guests",
                table: "PriceAlerts",
                columns: new[] { "GuestId", "StayId", "Arrival", "Departure", "Guests" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PriceAlerts_Status_CheckedUtc",
                table: "PriceAlerts",
                columns: new[] { "Status", "CheckedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_PriceAlerts_StayId",
                table: "PriceAlerts",
                column: "StayId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PriceAlertEvents");

            migrationBuilder.DropTable(
                name: "PriceAlerts");
        }
    }
}
