using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AmenityCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Category",
                table: "Amenities",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "general");

            migrationBuilder.AddColumn<bool>(
                name: "Published",
                table: "Amenities",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Amenities",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "Amenities",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_Amenities_Published_Category_SortOrder",
                table: "Amenities",
                columns: new[] { "Published", "Category", "SortOrder" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Amenities_Order",
                table: "Amenities",
                sql: "[SortOrder] BETWEEN 0 AND 9999 AND [Revision]>=0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Amenities_Published_Category_SortOrder",
                table: "Amenities");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Amenities_Order",
                table: "Amenities");

            migrationBuilder.DropColumn(
                name: "Category",
                table: "Amenities");

            migrationBuilder.DropColumn(
                name: "Published",
                table: "Amenities");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Amenities");

            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "Amenities");
        }
    }
}
