using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class GuestAccountSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DefaultGuests",
                table: "GuestProfiles",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IgnoreFavorites",
                table: "GuestProfiles",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "SettingsRevision",
                table: "GuestProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "TripPace",
                table: "GuestProfiles",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TripStyle",
                table: "GuestProfiles",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_GuestSettings",
                table: "GuestProfiles",
                sql: "[SettingsRevision]>=0 AND [DefaultGuests] BETWEEN 1 AND 100 AND [TripStyle] IN ('nature','culture','family') AND [TripPace] IN ('full','slow')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_GuestSettings",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "DefaultGuests",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "IgnoreFavorites",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "SettingsRevision",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "TripPace",
                table: "GuestProfiles");

            migrationBuilder.DropColumn(
                name: "TripStyle",
                table: "GuestProfiles");
        }
    }
}
