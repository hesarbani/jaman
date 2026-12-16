using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class WalletAdministration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'CREATE TRIGGER [dbo].[TR_LedgerTransfers_AppendOnly] ON [dbo].[LedgerTransfers]
                    INSTEAD OF UPDATE, DELETE AS BEGIN THROW 51002, ''Posted transfers are immutable.'', 1; END');
                """);
            migrationBuilder.AddColumn<bool>(
                name: "Frozen",
                table: "Wallets",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Wallets",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("""
                EXEC(N'CREATE TRIGGER [dbo].[TR_LedgerTransfers_Frozen] ON [dbo].[LedgerTransfers]
                    AFTER INSERT AS BEGIN SET NOCOUNT ON;
                    IF EXISTS(SELECT 1 FROM inserted i JOIN dbo.Wallets w ON w.Id=i.DebitId WHERE w.Frozen=1)
                    THROW 51003, ''Frozen wallet.'', 1; END');
                """);
            migrationBuilder.CreateTable(
                name: "WalletRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WalletId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PlatformId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OriginalId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TransferId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Operation = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    AmountIrr = table.Column<long>(type: "bigint", nullable: false),
                    RequestedBy = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    DecidedBy = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    DecisionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DecidedUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WalletRequests", x => x.Id);
                    table.CheckConstraint("CK_WalletRequests", "[Revision]>0 AND (([Operation] IN ('freeze','unfreeze') AND [AmountIrr]=0 AND [PlatformId] IS NULL) OR ([Operation] IN ('credit','debit','reverse') AND [AmountIrr]>0 AND [PlatformId] IS NOT NULL AND [PlatformId]<>[WalletId])) AND (([Operation]='reverse' AND [OriginalId] IS NOT NULL) OR ([Operation]<>'reverse' AND [OriginalId] IS NULL)) AND (([Status]='pending' AND [DecidedBy] IS NULL AND [DecidedUtc] IS NULL AND [DecisionReason] IS NULL) OR ([Status] IN ('approved','rejected') AND [DecidedBy] IS NOT NULL AND [DecidedBy]<>[RequestedBy] AND [DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL) OR ([Status]='cancelled' AND [DecidedBy] IS NOT NULL AND [DecidedBy]=[RequestedBy] AND [DecidedUtc] IS NOT NULL AND [DecisionReason] IS NOT NULL)) AND (([TransferId] IS NOT NULL AND [Status]='approved' AND [AmountIrr]>0) OR ([TransferId] IS NULL AND ([Status]<>'approved' OR [AmountIrr]=0)))");
                    table.ForeignKey(
                        name: "FK_WalletRequests_LedgerTransfers_OriginalId",
                        column: x => x.OriginalId,
                        principalTable: "LedgerTransfers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WalletRequests_LedgerTransfers_TransferId",
                        column: x => x.TransferId,
                        principalTable: "LedgerTransfers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WalletRequests_Users_DecidedBy",
                        column: x => x.DecidedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WalletRequests_Users_RequestedBy",
                        column: x => x.RequestedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WalletRequests_Wallets_PlatformId",
                        column: x => x.PlatformId,
                        principalTable: "Wallets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WalletRequests_Wallets_WalletId",
                        column: x => x.WalletId,
                        principalTable: "Wallets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_DecidedBy",
                table: "WalletRequests",
                column: "DecidedBy");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_OriginalId",
                table: "WalletRequests",
                column: "OriginalId",
                unique: true,
                filter: "[OriginalId] IS NOT NULL AND [Status]='approved'");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_PlatformId",
                table: "WalletRequests",
                column: "PlatformId");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_RequestedBy",
                table: "WalletRequests",
                column: "RequestedBy");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_Status_CreatedUtc",
                table: "WalletRequests",
                columns: new[] { "Status", "CreatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_TransferId",
                table: "WalletRequests",
                column: "TransferId",
                unique: true,
                filter: "[TransferId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_WalletId",
                table: "WalletRequests",
                column: "WalletId",
                unique: true,
                filter: "[Status]='pending'");

            migrationBuilder.CreateIndex(
                name: "IX_WalletRequests_WalletId_Revision",
                table: "WalletRequests",
                columns: new[] { "WalletId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS dbo.TR_LedgerTransfers_Frozen, dbo.TR_LedgerTransfers_AppendOnly;");
            migrationBuilder.DropTable(
                name: "WalletRequests");

            migrationBuilder.DropColumn(
                name: "Frozen",
                table: "Wallets");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Wallets");
        }
    }
}
