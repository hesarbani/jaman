using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class MarketReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MarketReports",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Start = table.Column<DateOnly>(type: "date", nullable: false),
                    Nights = table.Column<int>(type: "int", nullable: false),
                    Guests = table.Column<int>(type: "int", nullable: false),
                    Area = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    SameKind = table.Column<bool>(type: "bit", nullable: false),
                    SimilarCapacity = table.Column<bool>(type: "bit", nullable: false),
                    SampleSize = table.Column<int>(type: "int", nullable: false),
                    OwnIrr = table.Column<long>(type: "bigint", nullable: false),
                    MedianIrr = table.Column<long>(type: "bigint", nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketReports", x => x.Id);
                    table.CheckConstraint("CK_MarketReports", "[Nights] BETWEEN 1 AND 30 AND [Guests]>0 AND [SampleSize] BETWEEN 1 AND 100 AND [OwnIrr]>0 AND [MedianIrr]>0 AND [Area] IN ('city','district','country')");
                    table.ForeignKey(
                        name: "FK_MarketReports_Stays_StayId",
                        column: x => x.StayId,
                        principalTable: "Stays",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MarketReports_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketReports_OwnerId_StayId_CreatedUtc",
                table: "MarketReports",
                columns: new[] { "OwnerId", "StayId", "CreatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_MarketReports_OwnerId_StayId_Fingerprint",
                table: "MarketReports",
                columns: new[] { "OwnerId", "StayId", "Fingerprint" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MarketReports_StayId",
                table: "MarketReports",
                column: "StayId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MarketReports");
        }
    }
}
