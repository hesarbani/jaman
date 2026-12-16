using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ListingPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ListingPlans",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OriginalVersion = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    BankId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Step = table.Column<int>(type: "int", nullable: false),
                    Submitted = table.Column<bool>(type: "bit", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(90)", maxLength: 90, nullable: false),
                    Content = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Gallery = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    PhotoCount = table.Column<int>(type: "int", nullable: false),
                    Panorama = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ListingPlans", x => x.Id);
                    table.CheckConstraint("CK_ListingPlan", "[Step] BETWEEN 1 AND 9 AND [Revision]>0 AND [PhotoCount] BETWEEN 0 AND 4 AND ([Submitted]=0 OR ([StayId] IS NOT NULL AND [Step]=9 AND [PhotoCount]>0))");
                    table.ForeignKey(
                        name: "FK_ListingPlans_BankAccounts_BankId",
                        column: x => x.BankId,
                        principalTable: "BankAccounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ListingPlans_HostProfiles_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "HostProfiles",
                        principalColumn: "UserId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ListingPlans_Stays_StayId",
                        column: x => x.StayId,
                        principalTable: "Stays",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ListingPlans_BankId",
                table: "ListingPlans",
                column: "BankId");

            migrationBuilder.CreateIndex(
                name: "IX_ListingPlans_OwnerId_Submitted_UpdatedUtc",
                table: "ListingPlans",
                columns: new[] { "OwnerId", "Submitted", "UpdatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_ListingPlans_StayId_Submitted",
                table: "ListingPlans",
                columns: new[] { "StayId", "Submitted" },
                unique: true,
                filter: "[StayId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ListingPlans");
        }
    }
}
