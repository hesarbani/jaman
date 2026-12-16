using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PayoutApproval : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_SettlementItems_BookingId",
                table: "SettlementItems");

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Settlements",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Stage",
                table: "Settlements",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "waiting");

            migrationBuilder.AddColumn<bool>(
                name: "Released",
                table: "SettlementItems",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "PayoutDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SettlementId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: false),
                    LastFour = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: false),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PayoutDecisions", x => x.Id);
                    table.CheckConstraint("CK_PayoutDecisions", "[Revision]>0 AND [AmountIrr]>0 AND [Action] IN ('review','approve','hold','resume','reject')");
                    table.ForeignKey(
                        name: "FK_PayoutDecisions_Settlements_SettlementId",
                        column: x => x.SettlementId,
                        principalTable: "Settlements",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PayoutDecisions_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Settlements_Stage_CreatedUtc",
                table: "Settlements",
                columns: new[] { "Stage", "CreatedUtc" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Settlements_Stage",
                table: "Settlements",
                sql: "[Revision]>=0 AND [Stage] IN ('waiting','reviewed','held','approved','rejected') AND ([Stage]<>'rejected' OR [Status]='cancelled')");

            migrationBuilder.CreateIndex(
                name: "IX_SettlementItems_BookingId",
                table: "SettlementItems",
                column: "BookingId",
                unique: true,
                filter: "[Released]=0");

            migrationBuilder.CreateIndex(
                name: "IX_PayoutDecisions_ActorId",
                table: "PayoutDecisions",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_PayoutDecisions_SettlementId_Revision",
                table: "PayoutDecisions",
                columns: new[] { "SettlementId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PayoutDecisions");

            migrationBuilder.DropIndex(
                name: "IX_Settlements_Stage_CreatedUtc",
                table: "Settlements");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Settlements_Stage",
                table: "Settlements");

            migrationBuilder.DropIndex(
                name: "IX_SettlementItems_BookingId",
                table: "SettlementItems");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Settlements");

            migrationBuilder.DropColumn(
                name: "Stage",
                table: "Settlements");

            migrationBuilder.DropColumn(
                name: "Released",
                table: "SettlementItems");

            migrationBuilder.CreateIndex(
                name: "IX_SettlementItems_BookingId",
                table: "SettlementItems",
                column: "BookingId",
                unique: true);
        }
    }
}
