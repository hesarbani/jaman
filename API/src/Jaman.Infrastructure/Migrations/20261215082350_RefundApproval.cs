using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RefundApproval : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Refunds",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Stage",
                table: "Refunds",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "waiting");

            migrationBuilder.CreateTable(
                name: "RefundDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RefundId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: false),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RefundDecisions", x => x.Id);
                    table.CheckConstraint("CK_RefundDecisions", "[Revision]>0 AND [AmountIrr]>0 AND [Action] IN ('request','review','approve','hold','resume','reject','simulate')");
                    table.ForeignKey(
                        name: "FK_RefundDecisions_Refunds_RefundId",
                        column: x => x.RefundId,
                        principalTable: "Refunds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RefundDecisions_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Refunds_Stage_CreatedUtc",
                table: "Refunds",
                columns: new[] { "Stage", "CreatedUtc" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_RefundStage",
                table: "Refunds",
                sql: "[Revision]>=0 AND [Stage] IN ('waiting','reviewed','held','approved','rejected') AND ([Stage]<>'rejected' OR [Status]='failed')");

            migrationBuilder.CreateIndex(
                name: "IX_RefundDecisions_ActorId",
                table: "RefundDecisions",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_RefundDecisions_RefundId_Revision",
                table: "RefundDecisions",
                columns: new[] { "RefundId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RefundDecisions");

            migrationBuilder.DropIndex(
                name: "IX_Refunds_Stage_CreatedUtc",
                table: "Refunds");

            migrationBuilder.DropCheckConstraint(
                name: "CK_RefundStage",
                table: "Refunds");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Refunds");

            migrationBuilder.DropColumn(
                name: "Stage",
                table: "Refunds");
        }
    }
}
