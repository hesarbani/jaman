using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CommissionRules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "BaseIrr",
                table: "Commissions",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RuleId",
                table: "Commissions",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CommissionRules",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ScopeKey = table.Column<string>(type: "nvarchar(130)", maxLength: 130, nullable: false),
                    HostId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Contract = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    RateBps = table.Column<int>(type: "int", nullable: true),
                    MinIrr = table.Column<long>(type: "bigint", nullable: false),
                    MaxIrr = table.Column<long>(type: "bigint", nullable: true),
                    StartsOn = table.Column<DateOnly>(type: "date", nullable: false),
                    EndsOn = table.Column<DateOnly>(type: "date", nullable: true),
                    RequestedBy = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    DecidedBy = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    DecidedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DecisionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CommissionRules", x => x.Id);
                    table.CheckConstraint("CK_CommissionRules", "[Revision]>0 AND ([EndsOn] IS NULL OR [EndsOn]>=[StartsOn]) AND [MinIrr]>=0 AND ([MaxIrr] IS NULL OR [MaxIrr]>=[MinIrr]) AND (([RateBps] IS NULL AND [MinIrr]=0 AND [MaxIrr] IS NULL) OR ([RateBps] IS NOT NULL AND [RateBps] BETWEEN 0 AND 10000)) AND ([StayId] IS NULL OR [HostId] IS NOT NULL) AND (([Status]='pending' AND [DecidedBy] IS NULL AND [DecidedUtc] IS NULL AND [DecisionReason] IS NULL) OR ([DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL AND [DecidedBy] IS NOT NULL AND (([Status]='cancelled' AND [DecidedBy]=[RequestedBy]) OR ([Status] IN ('approved','rejected') AND [DecidedBy]<>[RequestedBy]))))");
                    table.ForeignKey(
                        name: "FK_CommissionRules_Stays_StayId",
                        column: x => x.StayId,
                        principalTable: "Stays",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionRules_Users_DecidedBy",
                        column: x => x.DecidedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionRules_Users_HostId",
                        column: x => x.HostId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionRules_Users_RequestedBy",
                        column: x => x.RequestedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Commissions_RuleId",
                table: "Commissions",
                column: "RuleId");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_DecidedBy",
                table: "CommissionRules",
                column: "DecidedBy");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_HostId",
                table: "CommissionRules",
                column: "HostId");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_RequestedBy",
                table: "CommissionRules",
                column: "RequestedBy");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_ScopeKey",
                table: "CommissionRules",
                column: "ScopeKey",
                unique: true,
                filter: "[Status]='pending'");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_ScopeKey_Revision",
                table: "CommissionRules",
                columns: new[] { "ScopeKey", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_Status_CreatedUtc",
                table: "CommissionRules",
                columns: new[] { "Status", "CreatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_CommissionRules_StayId",
                table: "CommissionRules",
                column: "StayId");

            migrationBuilder.AddForeignKey(
                name: "FK_Commissions_CommissionRules_RuleId",
                table: "Commissions",
                column: "RuleId",
                principalTable: "CommissionRules",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Commissions_CommissionRules_RuleId",
                table: "Commissions");

            migrationBuilder.DropTable(
                name: "CommissionRules");

            migrationBuilder.DropIndex(
                name: "IX_Commissions_RuleId",
                table: "Commissions");

            migrationBuilder.DropColumn(
                name: "BaseIrr",
                table: "Commissions");

            migrationBuilder.DropColumn(
                name: "RuleId",
                table: "Commissions");
        }
    }
}
