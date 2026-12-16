using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ReviewModeration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Decision",
                table: "Reviews",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Issue",
                table: "Reviews",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RepliedUtc",
                table: "Reviews",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyDecision",
                table: "Reviews",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyIssue",
                table: "Reviews",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyStatus",
                table: "Reviews",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Reviews",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("EXEC(N'UPDATE [Reviews] SET [ReplyStatus]=''pending'' WHERE [HostReply] IS NOT NULL')");
            migrationBuilder.CreateIndex(
                name: "IX_Reviews_ReplyStatus_CreatedUtc",
                table: "Reviews",
                columns: new[] { "ReplyStatus", "CreatedUtc" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_ReviewModeration",
                table: "Reviews",
                sql: "[Revision]>=0 AND ([ReplyStatus] IS NULL OR ([HostReply] IS NOT NULL AND [ReplyStatus] IN ('pending','published','rejected'))) AND ([Issue] IS NULL OR [Issue] IN ('report','appeal','closed')) AND ([ReplyIssue] IS NULL OR [ReplyIssue] IN ('report','appeal','closed'))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Reviews_ReplyStatus_CreatedUtc",
                table: "Reviews");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ReviewModeration",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "Decision",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "Issue",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "RepliedUtc",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "ReplyDecision",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "ReplyIssue",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "ReplyStatus",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Reviews");
        }
    }
}
