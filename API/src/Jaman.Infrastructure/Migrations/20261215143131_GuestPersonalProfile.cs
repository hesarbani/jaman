using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class GuestPersonalProfile : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<byte[]>(
                name: "Avatar",
                table: "GuestProfiles",
                type: "varbinary(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FirstName",
                table: "GuestProfiles",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Gender",
                table: "GuestProfiles",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "HomeCityId",
                table: "GuestProfiles",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastName",
                table: "GuestProfiles",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ProfileRevision",
                table: "GuestProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "ProfileUpdatedUtc",
                table: "GuestProfiles",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_GuestProfiles_HomeCityId",
                table: "GuestProfiles",
                column: "HomeCityId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GuestProfile",
                table: "GuestProfiles",
                sql: "[ProfileRevision]>=0 AND ([Gender] IS NULL OR [Gender] IN ('female','male','other'))");

            migrationBuilder.AddForeignKey(
                name: "FK_GuestProfiles_Cities_HomeCityId",
                table: "GuestProfiles",
                column: "HomeCityId",
                principalTable: "Cities",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_GuestProfiles_Cities_HomeCityId",
                table: "GuestProfiles");

            migrationBuilder.DropIndex(
                name: "IX_GuestProfiles_HomeCityId",
                table: "GuestProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GuestProfile",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "Avatar",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "FirstName",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "Gender",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "HomeCityId",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "LastName",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "ProfileRevision",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "ProfileUpdatedUtc",
                table: "GuestProfiles");
        }
    }
}
