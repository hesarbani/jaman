using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AiManagement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AiPolicies",
                columns: table => new
                {
                    Feature = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Model = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false),
                    DailyLimit = table.Column<int>(type: "int", nullable: false),
                    Budget = table.Column<long>(type: "bigint", nullable: false),
                    TimeoutMs = table.Column<int>(type: "int", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Version = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Stamp = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AiPolicies", x => x.Feature);
                    table.CheckConstraint("CK_AiPolicy", "[DailyLimit] BETWEEN 1 AND 10000 AND [Budget] BETWEEN 0 AND 1000000000 AND [TimeoutMs] BETWEEN 500 AND 10000 AND [Revision]>0 AND [Feature] IN ('trip','price','ticket','risk')");
                });

            migrationBuilder.CreateTable(
                name: "AiRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Feature = table.Column<string>(type: "nvarchar(16)", nullable: false),
                    Model = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Cost = table.Column<long>(type: "bigint", nullable: false),
                    LatencyMs = table.Column<int>(type: "int", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Scenario = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Result = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Decision = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    Score = table.Column<int>(type: "int", nullable: true),
                    ReviewerId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    ReviewedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AiRuns", x => x.Id);
                    table.CheckConstraint("CK_AiRun", "[Cost]>=0 AND [Status] IN ('pending','ok','local','timeout','invalid','limited','network','provider') AND (([Decision] IS NULL AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Score] IS NULL) OR ([Decision] IS NOT NULL AND [Decision] IN ('approve','reject') AND [ReviewerId] IS NOT NULL AND [ReviewedUtc] IS NOT NULL AND [Score] IS NOT NULL AND [Score] BETWEEN 1 AND 5 AND [Status] IN ('ok','local')))");
                    table.ForeignKey(
                        name: "FK_AiRuns_AiPolicies_Feature",
                        column: x => x.Feature,
                        principalTable: "AiPolicies",
                        principalColumn: "Feature",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AiRuns_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AiRuns_Users_ReviewerId",
                        column: x => x.ReviewerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AiRuns_ActorId",
                table: "AiRuns",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_AiRuns_AtUtc",
                table: "AiRuns",
                column: "AtUtc");

            migrationBuilder.CreateIndex(
                name: "IX_AiRuns_Feature_AtUtc",
                table: "AiRuns",
                columns: new[] { "Feature", "AtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_AiRuns_ReviewerId",
                table: "AiRuns",
                column: "ReviewerId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AiRuns");

            migrationBuilder.DropTable(
                name: "AiPolicies");
        }
    }
}
