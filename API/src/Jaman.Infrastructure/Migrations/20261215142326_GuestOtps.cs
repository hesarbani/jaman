using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class GuestOtps : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GuestOtps",
                columns: table => new
                {
                    PhoneKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Challenge = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Proof = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    SentUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    WindowUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Sends = table.Column<int>(type: "int", nullable: false),
                    Failures = table.Column<int>(type: "int", nullable: false),
                    Consumed = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GuestOtps", x => x.PhoneKey);
                    table.CheckConstraint("CK_GuestOtps", "[Sends] BETWEEN 1 AND 5 AND [Failures] BETWEEN 0 AND 5");
                });

            migrationBuilder.CreateIndex(
                name: "IX_GuestOtps_SentUtc",
                table: "GuestOtps",
                column: "SentUtc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GuestOtps");
        }
    }
}
