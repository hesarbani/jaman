using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LocationCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "Latitude",
                table: "Provinces",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Longitude",
                table: "Provinces",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Published",
                table: "Provinces",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Provinces",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Slug",
                table: "Provinces",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "Provinces",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<decimal>(
                name: "Latitude",
                table: "Districts",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Longitude",
                table: "Districts",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Published",
                table: "Districts",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Districts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Slug",
                table: "Districts",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "Districts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<decimal>(
                name: "Latitude",
                table: "Cities",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Longitude",
                table: "Cities",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Published",
                table: "Cities",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Cities",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Slug",
                table: "Cities",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "Cities",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_Provinces_Slug",
                table: "Provinces",
                column: "Slug",
                unique: true,
                filter: "[Slug] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Provinces_Location",
                table: "Provinces",
                sql: "[Revision]>=0 AND [SortOrder] BETWEEN 0 AND 9999 AND (([Latitude] IS NULL AND [Longitude] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180))");

            migrationBuilder.CreateIndex(
                name: "IX_Districts_CityId_Slug",
                table: "Districts",
                columns: new[] { "CityId", "Slug" },
                unique: true,
                filter: "[Slug] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Districts_Location",
                table: "Districts",
                sql: "[Revision]>=0 AND [SortOrder] BETWEEN 0 AND 9999 AND (([Latitude] IS NULL AND [Longitude] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180))");

            migrationBuilder.CreateIndex(
                name: "IX_Cities_ProvinceId_Slug",
                table: "Cities",
                columns: new[] { "ProvinceId", "Slug" },
                unique: true,
                filter: "[Slug] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Cities_Location",
                table: "Cities",
                sql: "[Revision]>=0 AND [SortOrder] BETWEEN 0 AND 9999 AND (([Latitude] IS NULL AND [Longitude] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Provinces_Slug",
                table: "Provinces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Provinces_Location",
                table: "Provinces");

            migrationBuilder.DropIndex(
                name: "IX_Districts_CityId_Slug",
                table: "Districts");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Districts_Location",
                table: "Districts");

            migrationBuilder.DropIndex(
                name: "IX_Cities_ProvinceId_Slug",
                table: "Cities");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Cities_Location",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "Latitude",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "Longitude",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "Published",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "Slug",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "Provinces");

            migrationBuilder.DropColumn(
                name: "Latitude",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "Longitude",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "Published",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "Slug",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "Districts");

            migrationBuilder.DropColumn(
                name: "Latitude",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "Longitude",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "Published",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "Slug",
                table: "Cities");

            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "Cities");
        }
    }
}
