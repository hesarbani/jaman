using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class FraudReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FraudCases",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Rule = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    Evidence = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ReviewerId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    DecisionBy = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    PublicReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FraudCases", x => x.Id);
                    table.CheckConstraint("CK_FraudCases", "[Priority] BETWEEN 1 AND 3 AND [Revision]>0 AND [Status] IN ('new','review','dismissed','confirmed','appealed','upheld','overturned')");
                    table.ForeignKey(
                        name: "FK_FraudCases_Users_DecisionBy",
                        column: x => x.DecisionBy,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FraudCases_Users_ReviewerId",
                        column: x => x.ReviewerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FraudCases_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FraudEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Action = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    PublicReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FraudEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FraudEvents_FraudCases_CaseId",
                        column: x => x.CaseId,
                        principalTable: "FraudCases",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FraudEvents_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FraudCases_DecisionBy",
                table: "FraudCases",
                column: "DecisionBy");

            migrationBuilder.CreateIndex(
                name: "IX_FraudCases_Fingerprint",
                table: "FraudCases",
                column: "Fingerprint",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FraudCases_ReviewerId",
                table: "FraudCases",
                column: "ReviewerId");

            migrationBuilder.CreateIndex(
                name: "IX_FraudCases_Status_Priority_UpdatedUtc",
                table: "FraudCases",
                columns: new[] { "Status", "Priority", "UpdatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FraudCases_UserId_Rule_CreatedUtc",
                table: "FraudCases",
                columns: new[] { "UserId", "Rule", "CreatedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FraudEvents_ActorId",
                table: "FraudEvents",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_FraudEvents_CaseId_Revision",
                table: "FraudEvents",
                columns: new[] { "CaseId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FraudEvents");

            migrationBuilder.DropTable(
                name: "FraudCases");
        }
    }
}
