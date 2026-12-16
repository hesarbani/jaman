using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class HostEnrollment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_VerificationRequests_UserId",
                table: "VerificationRequests");

            migrationBuilder.CreateTable(
                name: "HostEnrollments",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    SelfService = table.Column<bool>(type: "bit", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    VerifiedNationalHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HostEnrollments", x => x.UserId);
                    table.CheckConstraint("CK_HostEnrollment", "[Revision]>=0");
                    table.ForeignKey(
                        name: "FK_HostEnrollments_HostProfiles_UserId",
                        column: x => x.UserId,
                        principalTable: "HostProfiles",
                        principalColumn: "UserId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "HostEvidence",
                columns: table => new
                {
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Ciphertext = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    TermsVersion = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HostEvidence", x => x.DocumentId);
                    table.ForeignKey(
                        name: "FK_HostEvidence_IdentityDocuments_DocumentId",
                        column: x => x.DocumentId,
                        principalTable: "IdentityDocuments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VerificationRequests_UserId_SubmittedUtc",
                table: "VerificationRequests",
                columns: new[] { "UserId", "SubmittedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_HostEnrollments_VerifiedNationalHash",
                table: "HostEnrollments",
                column: "VerifiedNationalHash",
                unique: true,
                filter: "[VerifiedNationalHash] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HostEnrollments");

            migrationBuilder.DropTable(
                name: "HostEvidence");

            migrationBuilder.DropIndex(
                name: "IX_VerificationRequests_UserId_SubmittedUtc",
                table: "VerificationRequests");

            migrationBuilder.CreateIndex(
                name: "IX_VerificationRequests_UserId",
                table: "VerificationRequests",
                column: "UserId");
        }
    }
}
