using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OwnershipDocuments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "OwnershipDocuments",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StayId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Page = table.Column<int>(type: "int", nullable: false),
                    Ciphertext = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    SubmittedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    ReviewerId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    ReviewedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OwnershipDocuments", x => x.Id);
                    table.CheckConstraint("CK_Ownership", "[Page] BETWEEN 1 AND 10 AND [Kind] IN ('deed','lease','agency','permit') AND (([Status]='pending' AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Reason] IS NULL) OR ([Status] IN ('approved','rejected') AND [ReviewerId] IS NOT NULL AND [ReviewerId]<>[OwnerId] AND [ReviewedUtc] IS NOT NULL AND [Reason] IS NOT NULL))");
                    table.ForeignKey(
                        name: "FK_OwnershipDocuments_HostProfiles_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "HostProfiles",
                        principalColumn: "UserId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OwnershipDocuments_Stays_StayId",
                        column: x => x.StayId,
                        principalTable: "Stays",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OwnershipDocuments_Users_ReviewerId",
                        column: x => x.ReviewerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_OwnershipDocuments_OwnerId",
                table: "OwnershipDocuments",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_OwnershipDocuments_ReviewerId",
                table: "OwnershipDocuments",
                column: "ReviewerId");

            migrationBuilder.CreateIndex(
                name: "IX_OwnershipDocuments_Status_SubmittedUtc",
                table: "OwnershipDocuments",
                columns: new[] { "Status", "SubmittedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_OwnershipDocuments_StayId_OwnerId_Kind_Page",
                table: "OwnershipDocuments",
                columns: new[] { "StayId", "OwnerId", "Kind", "Page" },
                unique: true,
                filter: "[Status]<>'rejected'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OwnershipDocuments");
        }
    }
}
