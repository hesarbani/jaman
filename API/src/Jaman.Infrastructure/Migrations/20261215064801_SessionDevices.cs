using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SessionDevices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClientName",
                table: "Sessions",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeviceKey",
                table: "Sessions",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EndKind",
                table: "Sessions",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EndReason",
                table: "Sessions",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EndedBy",
                table: "Sessions",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastSeenUtc",
                table: "Sessions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Platform",
                table: "Sessions",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "StartedUtc",
                table: "Sessions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Sessions_LastSeenUtc",
                table: "Sessions",
                column: "LastSeenUtc");

            migrationBuilder.CreateIndex(
                name: "IX_Sessions_UserId_DeviceKey_RevokedUtc",
                table: "Sessions",
                columns: new[] { "UserId", "DeviceKey", "RevokedUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Sessions_LastSeenUtc",
                table: "Sessions");

            migrationBuilder.DropIndex(
                name: "IX_Sessions_UserId_DeviceKey_RevokedUtc",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "ClientName",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "DeviceKey",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "EndKind",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "EndReason",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "EndedBy",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "LastSeenUtc",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "Platform",
                table: "Sessions");

            migrationBuilder.DropColumn(
                name: "StartedUtc",
                table: "Sessions");
        }
    }
}
