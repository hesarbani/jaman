using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OwnerProfile : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<byte[]>(
                name: "Avatar",
                table: "HostProfiles",
                type: "varbinary(max)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "HomeCityId",
                table: "HostProfiles",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "HostingSince",
                table: "HostProfiles",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Languages",
                table: "HostProfiles",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ProfileRevision",
                table: "HostProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "ProfileUpdatedUtc",
                table: "HostProfiles",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_HostProfiles_HomeCityId",
                table: "HostProfiles",
                column: "HomeCityId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_HostProfiles_Details",
                table: "HostProfiles",
                sql: "[ProfileRevision]>=0 AND ([HostingSince] IS NULL OR [HostingSince] BETWEEN 1300 AND 1600)");

            migrationBuilder.AddForeignKey(
                name: "FK_HostProfiles_Cities_HomeCityId",
                table: "HostProfiles",
                column: "HomeCityId",
                principalTable: "Cities",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_HostProfiles_Cities_HomeCityId",
                table: "HostProfiles");

            migrationBuilder.DropIndex(
                name: "IX_HostProfiles_HomeCityId",
                table: "HostProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_HostProfiles_Details",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "Avatar",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "HomeCityId",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "HostingSince",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "Languages",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "ProfileRevision",
                table: "HostProfiles");

            migrationBuilder.DropColumn(
                name: "ProfileUpdatedUtc",
                table: "HostProfiles");
        }
    }
}
