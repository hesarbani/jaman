using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CampaignRules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "CapIrr",
                table: "Discounts",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Enabled",
                table: "Discounts",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<long>(
                name: "MinIrr",
                table: "Discounts",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<int>(
                name: "MinNights",
                table: "Discounts",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "PerGuest",
                table: "Discounts",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "BudgetIrr",
                table: "Campaigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                table: "Campaigns",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Campaigns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "Suspended",
                table: "Campaigns",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddCheckConstraint(
                name: "CK_DiscountLimits",
                table: "Discounts",
                sql: "[MinNights] BETWEEN 1 AND 90 AND [MinIrr]>=0 AND ([CapIrr] IS NULL OR [CapIrr]>0) AND ([PerGuest] IS NULL OR [PerGuest] BETWEEN 1 AND [MaxUses])");

            migrationBuilder.CreateIndex(
                name: "IX_Campaigns_OwnerId",
                table: "Campaigns",
                column: "OwnerId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_CampaignBudget",
                table: "Campaigns",
                sql: "[Revision]>=0 AND ([BudgetIrr] IS NULL OR [BudgetIrr]>0)");

            migrationBuilder.AddForeignKey(
                name: "FK_Campaigns_Users_OwnerId",
                table: "Campaigns",
                column: "OwnerId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Campaigns_Users_OwnerId",
                table: "Campaigns");

            migrationBuilder.DropCheckConstraint(
                name: "CK_DiscountLimits",
                table: "Discounts");

            migrationBuilder.DropIndex(
                name: "IX_Campaigns_OwnerId",
                table: "Campaigns");

            migrationBuilder.DropCheckConstraint(
                name: "CK_CampaignBudget",
                table: "Campaigns");

            migrationBuilder.DropColumn(
                name: "CapIrr",
                table: "Discounts");

            migrationBuilder.DropColumn(
                name: "Enabled",
                table: "Discounts");

            migrationBuilder.DropColumn(
                name: "MinIrr",
                table: "Discounts");

            migrationBuilder.DropColumn(
                name: "MinNights",
                table: "Discounts");

            migrationBuilder.DropColumn(
                name: "PerGuest",
                table: "Discounts");

            migrationBuilder.DropColumn(
                name: "BudgetIrr",
                table: "Campaigns");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                table: "Campaigns");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Campaigns");

            migrationBuilder.DropColumn(
                name: "Suspended",
                table: "Campaigns");
        }
    }
}
