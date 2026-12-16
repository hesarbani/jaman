using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdvancedTickets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AssigneeId",
                table: "Tickets",
                type: "nvarchar(80)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ClosedUtc",
                table: "Tickets",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Department",
                table: "Tickets",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "support");

            migrationBuilder.AddColumn<string>(
                name: "Priority",
                table: "Tickets",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "normal");

            migrationBuilder.AddColumn<DateTime>(
                name: "ResponseStartUtc",
                table: "Tickets",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Tickets",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "State",
                table: "Tickets",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "open");

            migrationBuilder.AddColumn<string>(
                name: "Subject",
                table: "Tickets",
                type: "nvarchar(140)",
                maxLength: 140,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedUtc",
                table: "Tickets",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Action",
                table: "TicketMessages",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "reply");

            migrationBuilder.AddColumn<byte[]>(
                name: "Attachment",
                table: "TicketMessages",
                type: "varbinary(max)",
                maxLength: 36864,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Detail",
                table: "TicketMessages",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "TicketMessages",
                type: "int",
                nullable: true);

            migrationBuilder.Sql("EXEC(N'UPDATE Tickets SET State=N''waiting'' WHERE LEN(Reply)>0')");
            migrationBuilder.CreateIndex(
                name: "IX_Tickets_AssigneeId",
                table: "Tickets",
                column: "AssigneeId");

            migrationBuilder.CreateIndex(
                name: "IX_Tickets_Department_State_UpdatedUtc",
                table: "Tickets",
                columns: new[] { "Department", "State", "UpdatedUtc" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Tickets_Workflow",
                table: "Tickets",
                sql: "[Revision]>=0 AND [Priority] IN ('normal','high','urgent') AND [Department] IN ('support','booking','finance','technical','listing') AND (([State]='closed' AND [ClosedUtc] IS NOT NULL) OR ([State] IN ('open','active','waiting') AND [ClosedUtc] IS NULL))");

            migrationBuilder.CreateIndex(
                name: "IX_TicketMessages_TicketId_Revision",
                table: "TicketMessages",
                columns: new[] { "TicketId", "Revision" },
                unique: true,
                filter: "[Revision] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_TicketMessages_Action",
                table: "TicketMessages",
                sql: "[Action] IN ('open','reply','follow','claim','note','transfer','priority','close','reopen')");

            migrationBuilder.AddForeignKey(
                name: "FK_Tickets_Users_AssigneeId",
                table: "Tickets",
                column: "AssigneeId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Tickets_Users_AssigneeId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_AssigneeId",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_Tickets_Department_State_UpdatedUtc",
                table: "Tickets");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Tickets_Workflow",
                table: "Tickets");

            migrationBuilder.DropIndex(
                name: "IX_TicketMessages_TicketId_Revision",
                table: "TicketMessages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_TicketMessages_Action",
                table: "TicketMessages");

            migrationBuilder.DropColumn(
                name: "AssigneeId",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "ClosedUtc",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Department",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Priority",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "ResponseStartUtc",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "State",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Subject",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "UpdatedUtc",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "Action",
                table: "TicketMessages");

            migrationBuilder.DropColumn(
                name: "Attachment",
                table: "TicketMessages");

            migrationBuilder.DropColumn(
                name: "Detail",
                table: "TicketMessages");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "TicketMessages");
        }
    }
}
