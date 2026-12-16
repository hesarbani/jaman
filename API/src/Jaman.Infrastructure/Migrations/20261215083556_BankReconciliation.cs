using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BankReconciliation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ReconciliationRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Day = table.Column<DateOnly>(type: "date", nullable: false),
                    Source = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    Provider = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    State = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReconciliationRuns", x => x.Id);
                    table.CheckConstraint("CK_ReconciliationRuns", "[Version]>0 AND [Revision]>0 AND [State] IN ('open','closed','archived') AND [Source] IN ('gateway','bank','payout')");
                    table.ForeignKey(
                        name: "FK_ReconciliationRuns_Users_CreatedBy",
                        column: x => x.CreatedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ReconciliationLines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RunId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Position = table.Column<int>(type: "int", nullable: false),
                    Reference = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    ReportKind = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    SystemKind = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    ReportIrr = table.Column<long>(type: "bigint", nullable: true),
                    SystemIrr = table.Column<long>(type: "bigint", nullable: true),
                    TransactionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SettlementId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Issue = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    State = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReconciliationLines", x => x.Id);
                    table.UniqueConstraint("AK_ReconciliationLines_Id_RunId", x => new { x.Id, x.RunId });
                    table.CheckConstraint("CK_ReconciliationLines", "[Position]>0 AND [State] IN ('matched','open','reviewed','resolved') AND [Issue] IN ('matched','missing','extra','duplicate','amount','kind','ledger') AND ([ReportIrr] IS NOT NULL OR [SystemIrr] IS NOT NULL) AND ([ReportIrr] IS NULL OR [ReportIrr]>0) AND ([SystemIrr] IS NULL OR [SystemIrr]>0)");
                    table.ForeignKey(
                        name: "FK_ReconciliationLines_PaymentTransactions_TransactionId",
                        column: x => x.TransactionId,
                        principalTable: "PaymentTransactions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ReconciliationLines_ReconciliationRuns_RunId",
                        column: x => x.RunId,
                        principalTable: "ReconciliationRuns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ReconciliationLines_Settlements_SettlementId",
                        column: x => x.SettlementId,
                        principalTable: "Settlements",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ReconciliationEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RunId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LineId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReconciliationEvents", x => x.Id);
                    table.CheckConstraint("CK_ReconciliationEvents", "[Revision]>0 AND [Action] IN ('import','archive','review','return','resolve','reopen','close')");
                    table.ForeignKey(
                        name: "FK_ReconciliationEvents_ReconciliationLines_LineId_RunId",
                        columns: x => new { x.LineId, x.RunId },
                        principalTable: "ReconciliationLines",
                        principalColumns: new[] { "Id", "RunId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ReconciliationEvents_ReconciliationRuns_RunId",
                        column: x => x.RunId,
                        principalTable: "ReconciliationRuns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ReconciliationEvents_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationEvents_ActorId",
                table: "ReconciliationEvents",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationEvents_LineId_RunId",
                table: "ReconciliationEvents",
                columns: new[] { "LineId", "RunId" });

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationEvents_RunId_Revision",
                table: "ReconciliationEvents",
                columns: new[] { "RunId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationLines_RunId_Position",
                table: "ReconciliationLines",
                columns: new[] { "RunId", "Position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationLines_RunId_State",
                table: "ReconciliationLines",
                columns: new[] { "RunId", "State" });

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationLines_SettlementId",
                table: "ReconciliationLines",
                column: "SettlementId");

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationLines_TransactionId",
                table: "ReconciliationLines",
                column: "TransactionId");

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationRuns_CreatedBy",
                table: "ReconciliationRuns",
                column: "CreatedBy");

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationRuns_Day_Source_Provider",
                table: "ReconciliationRuns",
                columns: new[] { "Day", "Source", "Provider" },
                unique: true,
                filter: "[State]<>'archived'");

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationRuns_Day_Source_Provider_Version",
                table: "ReconciliationRuns",
                columns: new[] { "Day", "Source", "Provider", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReconciliationRuns_State_CreatedUtc",
                table: "ReconciliationRuns",
                columns: new[] { "State", "CreatedUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ReconciliationEvents");

            migrationBuilder.DropTable(
                name: "ReconciliationLines");

            migrationBuilder.DropTable(
                name: "ReconciliationRuns");
        }
    }
}
