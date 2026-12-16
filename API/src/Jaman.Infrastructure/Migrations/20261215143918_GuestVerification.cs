using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class GuestVerification : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "VerifiedNationalHash",
                table: "GuestProfiles",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "VerifiedUtc",
                table: "GuestProfiles",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_GuestProfiles_VerifiedNationalHash",
                table: "GuestProfiles",
                column: "VerifiedNationalHash",
                unique: true,
                filter: "[VerifiedNationalHash] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_GuestProfiles_VerifiedNationalHash",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "VerifiedNationalHash",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "VerifiedUtc",
                table: "GuestProfiles");
        }
    }
}
