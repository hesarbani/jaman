using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BookingVisits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BookingVisits",
                columns: table => new
                {
                    BookingId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Headcount = table.Column<int>(type: "int", nullable: false),
                    EnteredUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EnteredBy = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    EntryNote = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ExitedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ExitedBy = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    ExitNote = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BookingVisits", x => x.BookingId);
                    table.CheckConstraint("CK_BookingVisits", "[Headcount]>0 AND (([ExitedUtc] IS NULL AND [ExitedBy] IS NULL AND [ExitNote] IS NULL) OR ([ExitedUtc] IS NOT NULL AND [ExitedBy] IS NOT NULL AND [ExitedUtc]>=[EnteredUtc]))");
                    table.ForeignKey(
                        name: "FK_BookingVisits_Bookings_BookingId_StayId",
                        columns: x => new { x.BookingId, x.StayId },
                        principalTable: "Bookings",
                        principalColumns: new[] { "Id", "StayId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BookingVisits_Users_EnteredBy",
                        column: x => x.EnteredBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_BookingVisits_Users_ExitedBy",
                        column: x => x.ExitedBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BookingVisits_BookingId_StayId",
                table: "BookingVisits",
                columns: new[] { "BookingId", "StayId" });

            migrationBuilder.CreateIndex(
                name: "IX_BookingVisits_EnteredBy",
                table: "BookingVisits",
                column: "EnteredBy");

            migrationBuilder.CreateIndex(
                name: "IX_BookingVisits_ExitedBy",
                table: "BookingVisits",
                column: "ExitedBy");

            migrationBuilder.CreateIndex(
                name: "IX_BookingVisits_StayId",
                table: "BookingVisits",
                column: "StayId",
                unique: true,
                filter: "[ExitedUtc] IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BookingVisits");
        }
    }
}
