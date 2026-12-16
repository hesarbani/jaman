using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdminActivity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ActorName",
                table: "AuditEntry",
                type: "nvarchar(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ActorRole",
                table: "AuditEntry",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RequestId",
                table: "AuditEntry",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "AuditEntry",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SessionId",
                table: "AuditEntry",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "StatusCode",
                table: "AuditEntry",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Target",
                table: "AuditEntry",
                type: "nvarchar(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.Sql("""
                EXEC(N'CREATE TRIGGER [dbo].[TR_AuditEntry_AppendOnly] ON [dbo].[AuditEntry]
                    INSTEAD OF UPDATE, DELETE AS
                    BEGIN
                      THROW 51001, ''Audit entries are append-only.'', 1;
                    END');
                """);

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntry_ActorId_AtUtc",
                table: "AuditEntry",
                columns: new[] { "ActorId", "AtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntry_ActorRole_AtUtc_Id",
                table: "AuditEntry",
                columns: new[] { "ActorRole", "AtUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntry_RequestId",
                table: "AuditEntry",
                column: "RequestId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS [dbo].[TR_AuditEntry_AppendOnly];");
            migrationBuilder.DropIndex(
                name: "IX_AuditEntry_ActorId_AtUtc",
                table: "AuditEntry");

            migrationBuilder.DropIndex(
                name: "IX_AuditEntry_ActorRole_AtUtc_Id",
                table: "AuditEntry");

            migrationBuilder.DropIndex(
                name: "IX_AuditEntry_RequestId",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "ActorName",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "ActorRole",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "RequestId",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "SessionId",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "StatusCode",
                table: "AuditEntry");

            migrationBuilder.DropColumn(
                name: "Target",
                table: "AuditEntry");
        }
    }
}
