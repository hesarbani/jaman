using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PaymentReviews : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PaymentReviews",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    State = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PaymentReviews", x => x.Id);
                    table.CheckConstraint("CK_PaymentReview", "[Revision]>0 AND [State] IN ('open','escalated','closed')");
                    table.ForeignKey(
                        name: "FK_PaymentReviews_Payments_PaymentId",
                        column: x => x.PaymentId,
                        principalTable: "Payments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReviews_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentTransactions_CreatedUtc_Id",
                table: "PaymentTransactions",
                columns: new[] { "CreatedUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentTransactions_PaymentId_Kind_Status",
                table: "PaymentTransactions",
                columns: new[] { "PaymentId", "Kind", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_Payments_CreatedUtc_Id",
                table: "Payments",
                columns: new[] { "CreatedUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReviews_ActorId",
                table: "PaymentReviews",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReviews_PaymentId_Revision",
                table: "PaymentReviews",
                columns: new[] { "PaymentId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PaymentReviews");

            migrationBuilder.DropIndex(
                name: "IX_PaymentTransactions_CreatedUtc_Id",
                table: "PaymentTransactions");

            migrationBuilder.DropIndex(
                name: "IX_PaymentTransactions_PaymentId_Kind_Status",
                table: "PaymentTransactions");

            migrationBuilder.DropIndex(
                name: "IX_Payments_CreatedUtc_Id",
                table: "Payments");
        }
    }
}
